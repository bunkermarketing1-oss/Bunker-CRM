import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { getMetaConfig, probeMetaGraph, type MetaProbeResult } from "@/lib/integrations/meta";
import { ACCOUNT_TYPE, META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS } from "@/lib/constants/integrations";
import { MESSAGE_CHANNEL } from "@/lib/constants/messaging";
import { INSTAGRAM_WEBHOOK_TRACE_ACTION } from "@/services/meta-messaging.service";
import type { InstagramAccountDiagnosis, InstagramDiagnosis } from "@/types/integrations";

const MESSAGES_FIELD = "messages";
const REQUIRED_SCOPES = ["instagram_manage_messages", "instagram_basic", "pages_messaging", "pages_manage_metadata"];
const PAGE_SUBSCRIBED_FIELDS = "leadgen,messages,messaging_postbacks,message_echoes,feed";

interface SubscribedApp {
  id?: string;
  name?: string;
  subscribed_fields?: string[];
}

interface ConversationSummary {
  updated_time?: string;
  participants?: { data?: { username?: string }[] };
  messages?: { data?: { created_time?: string; from?: { username?: string } }[] };
}

interface DebugTokenData {
  is_valid?: boolean;
  scopes?: string[];
  granular_scopes?: { scope: string; target_ids?: string[] }[];
  error?: { message?: string };
}

function safeParse(json: string | null): Record<string, unknown> {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

const dataOf = <T>(result: MetaProbeResult): T | null => (result.ok ? (result.data as T) : null);

/**
 * Revisa, cuenta por cuenta, todo lo que Meta exige para entregar mensajes de Instagram a la bandeja de una marca:
 * token válido y con permisos, Página suscrita a la app con el campo `messages`, y acceso real a las conversaciones.
 * Con `fix` vuelve a suscribir la Página. Nunca devuelve tokens.
 */
export async function diagnoseInstagramMessaging(
  organizationId: string,
  clientId: string,
  fix: boolean
): Promise<InstagramDiagnosis> {
  const config = getMetaConfig();
  const [accounts, instagramMessagesInCrm, lastMessage] = await Promise.all([
    prisma.connectedAccount.findMany({
      where: {
        organizationId,
        clientId,
        accountType: { in: [ACCOUNT_TYPE.INSTAGRAM_BUSINESS, ACCOUNT_TYPE.FACEBOOK_PAGE] },
      },
      select: { accountName: true, accountType: true, externalId: true, status: true, accessTokenEnc: true, metadataJson: true },
    }),
    prisma.message.count({ where: { organizationId, clientId, channel: MESSAGE_CHANNEL.INSTAGRAM } }),
    prisma.message.findFirst({
      where: { organizationId, clientId, channel: MESSAGE_CHANNEL.INSTAGRAM },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const pages = accounts.filter((account) => account.accountType === ACCOUNT_TYPE.FACEBOOK_PAGE);
  const igAccounts = accounts.filter((account) => account.accountType === ACCOUNT_TYPE.INSTAGRAM_BUSINESS);
  const results: InstagramAccountDiagnosis[] = [];

  for (const ig of igAccounts) {
    const problems: string[] = [];
    const checks: Record<string, unknown> = {};
    let pageId: string | null = null;
    try {
      pageId = JSON.parse(ig.metadataJson || "{}").pageId ?? null;
    } catch {
      pageId = null;
    }
    const page = pages.find((candidate) => candidate.externalId === pageId) ?? null;
    const diagnosis: InstagramAccountDiagnosis = {
      account: ig.accountName,
      status: ig.status,
      igAccountId: ig.externalId,
      pageId,
      pageName: page?.accountName ?? null,
      checks,
      problems,
    };
    results.push(diagnosis);

    if (!pageId) problems.push("La cuenta no tiene guardada su Página de Facebook: reconecta Meta en Conexiones.");
    if (!page) problems.push("La Página de Facebook enlazada no está asignada a esta marca en Conexiones.");

    let token: string;
    try {
      token = decryptSecret(ig.accessTokenEnc || "");
    } catch {
      problems.push("No se pudo leer el token guardado: reconecta Meta en Conexiones.");
      continue;
    }
    if (!pageId || !ig.externalId) continue;

    // 1. Token: validez y permisos concedidos.
    if (config) {
      const debug = await probeMetaGraph("debug_token", {
        input_token: token,
        access_token: `${config.appId}|${config.appSecret}`,
      });
      const data = dataOf<{ data?: DebugTokenData }>(debug)?.data;
      if (!debug.ok || !data) {
        checks.token = debug.ok ? "sin datos" : debug.error;
        problems.push("No se pudo validar el token con Meta.");
      } else {
        const scopes = data.scopes ?? [];
        const missing = REQUIRED_SCOPES.filter((scope) => !scopes.includes(scope));
        const messageTargets = data.granular_scopes?.find((item) => item.scope === "instagram_manage_messages")?.target_ids;
        checks.token = {
          valid: Boolean(data.is_valid),
          missingScopes: missing,
          // Sin target_ids el permiso vale para todas las cuentas; con lista, la cuenta debe estar incluida.
          messagesPermissionCoversThisAccount: messageTargets ? messageTargets.includes(ig.externalId) : true,
        };
        if (!data.is_valid) problems.push(`El token ya no es válido (${data.error?.message ?? "expirado"}): reconecta Meta.`);
        if (missing.length > 0) problems.push(`Faltan permisos en el token: ${missing.join(", ")}. Reconecta Meta y acéptalos todos.`);
        if (messageTargets && !messageTargets.includes(ig.externalId)) {
          problems.push("Al conectar Meta no se marcó esta cuenta de Instagram para el permiso de mensajes: reconecta y selecciónala.");
        }
      }
    }

    // 2. La Página enlazada debe estar suscrita a la app con el campo messages.
    if (fix) {
      checks.pageSubscribeAttempt = await probeMetaGraph(
        `${pageId}/subscribed_apps`,
        { subscribed_fields: PAGE_SUBSCRIBED_FIELDS, access_token: token },
        "POST"
      );
    }
    const subscribed = await probeMetaGraph(`${pageId}/subscribed_apps`, { access_token: token });
    const apps = dataOf<{ data?: SubscribedApp[] }>(subscribed)?.data ?? [];
    const ownApp = config ? apps.find((app) => app.id === config.appId) : apps[0];
    checks.pageSubscription = subscribed.ok
      ? { apps: apps.map((app) => ({ name: app.name, fields: app.subscribed_fields })), thisAppSubscribed: Boolean(ownApp) }
      : subscribed.error;
    if (!subscribed.ok) problems.push(`No se pudo leer la suscripción de la Página: ${subscribed.error}`);
    else if (!ownApp) problems.push("La Página no está suscrita a la app del CRM: abre este diagnóstico con &fix=1 para suscribirla.");
    else if (!ownApp.subscribed_fields?.includes(MESSAGES_FIELD)) {
      problems.push("La Página está suscrita pero sin el campo messages: abre este diagnóstico con &fix=1.");
    }

    // 3. Acceso real a las conversaciones de Instagram (falla si la cuenta no permite el acceso a mensajes).
    const startedAt = Date.now();
    let conversations = await probeMetaGraph(
      `${pageId}/conversations`,
      { platform: "instagram", fields: "id,updated_time", limit: "3", access_token: token },
      "GET",
      META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS
    );
    // Una cuenta con muchísimas conversaciones hace que Meta se demore: se reintenta pidiendo lo mínimo (1 sola, solo id).
    const isTimeout = (result: typeof conversations) => !result.ok && /time ?out/i.test(result.error ?? "");
    let retriedSmaller = false;
    if (isTimeout(conversations)) {
      retriedSmaller = true;
      conversations = await probeMetaGraph(
        `${pageId}/conversations`,
        { platform: "instagram", fields: "id", limit: "1", access_token: token },
        "GET",
        META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS
      );
    }
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    const conversationsBody = dataOf<{ data?: { updated_time?: string }[]; paging?: { next?: string } }>(conversations);
    const list = conversationsBody?.data ?? [];
    checks.instagramConversations = conversations.ok
      ? {
          count: list.length,
          latest: list[0]?.updated_time ?? null,
          seconds,
          // Meta a veces devuelve una primera página vacía con más páginas detrás.
          hasMorePages: Boolean(conversationsBody?.paging?.next),
        }
      : { error: conversations.error, code: conversations.code, seconds, retriedSmaller };

    // Si la lista no responde, se prueban vías más ligeras para saber si el problema es solo esa consulta o toda la cuenta.
    if (isTimeout(conversations)) {
      const quickMs = 25_000;
      const [viaAccount, igSubscription, messenger] = await Promise.all([
        probeMetaGraph(`${ig.externalId}/conversations`, { platform: "instagram", fields: "id", limit: "1", access_token: token }, "GET", quickMs),
        probeMetaGraph(`${ig.externalId}/subscribed_apps`, { access_token: token }, "GET", quickMs),
        probeMetaGraph(`${pageId}/conversations`, { platform: "messenger", fields: "id", limit: "1", access_token: token }, "GET", quickMs),
      ]);
      checks.lighterProbes = {
        conversationsViaInstagramAccount: viaAccount.ok ? "responde" : viaAccount.error,
        instagramAccountSubscribedApps: igSubscription.ok ? igSubscription.data : igSubscription.error,
        messengerConversationsSamePage: messenger.ok ? "responde" : messenger.error,
      };
      if (!viaAccount.ok && messenger.ok && igSubscription.ok) {
        problems.push(
          'Lo nuestro está bien (token, permisos, suscripción, Messenger de la Página responde) pero Meta no entrega los mensajes de Instagram. Posiblemente falta "Permitir acceso a los mensajes" en la app de Instagram, o la cuenta de Instagram no está bien enlazada a la Página (Facebook → Configuración de la Página → Cuentas vinculadas → Instagram). Prueba con un mensaje real desde una cuenta con rol en la app.'
        );
      }
      if (viaAccount.ok) {
        problems.push("Por la cuenta de Instagram directamente Meta sí responde: el CRM usará esa vía en la próxima sincronización.");
      }
    }

    // Misma consulta directamente sobre la cuenta de Instagram, por si Meta solo responde por esa vía.
    if (conversations.ok && list.length === 0) {
      const direct = await probeMetaGraph(
        `${ig.externalId}/conversations`,
        { platform: "instagram", fields: "id,updated_time", limit: "3", access_token: token },
        "GET",
        META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS
      );
      const directList = dataOf<{ data?: unknown[] }>(direct)?.data ?? [];
      checks.instagramConversationsViaAccount = direct.ok ? { count: directList.length } : { error: direct.error, code: direct.code };
    }
    if (!conversations.ok) {
      problems.push(
        isTimeout(conversations)
          ? "Meta no responde a tiempo con esta cuenta (Timeout), ni pidiendo lo mínimo. Posiblemente la cuenta tiene muchísimas conversaciones o Meta está lento: vuelve a diagnosticar en unos minutos. Si sigue igual, es un fallo de Meta con esta cuenta, no del CRM."
          : `Meta no deja leer los mensajes: "${conversations.error}". Posiblemente quien conectó Meta no tiene acceso de mensajes a esta cuenta.`
      );
    } else if (list.length === 0) {
      problems.push(
        'Meta no entrega ninguna conversación. Posiblemente falta activar "Permitir acceso a los mensajes" en la app de Instagram de esta cuenta (Configuración → Mensajes → Herramientas conectadas).'
      );
    }

    // Qué conversaciones entrega Meta ahora mismo (quién y cuándo, sin el texto) y qué avisos recibió el CRM.
    if (conversations.ok && list.length > 0) {
      const detail = await probeMetaGraph(
        `${pageId}/conversations`,
        {
          platform: "instagram",
          fields: "updated_time,participants{username},messages.limit(1){created_time,from}",
          limit: "10",
          access_token: token,
        },
        "GET",
        META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS
      );
      checks.conversationsFromMeta = detail.ok
        ? (dataOf<{ data?: ConversationSummary[] }>(detail)?.data ?? []).map((conversation) => ({
            with: (conversation.participants?.data ?? []).map((participant) => participant.username).filter(Boolean),
            updated: conversation.updated_time,
            lastMessageFrom: conversation.messages?.data?.[0]?.from?.username ?? null,
            lastMessageAt: conversation.messages?.data?.[0]?.created_time ?? null,
          }))
        : { error: detail.error, code: detail.code };
    }

    // 4. La cuenta de Instagram responde con este token.
    const profile = await probeMetaGraph(ig.externalId, { fields: "username", access_token: token });
    checks.instagramProfile = profile.ok ? profile.data : profile.error;
    if (!profile.ok) problems.push(`Meta no deja leer la cuenta de Instagram: ${profile.error}`);
  }

  const webhookTraces = await prisma.auditLog.findMany({
    where: { organizationId, action: INSTAGRAM_WEBHOOK_TRACE_ACTION },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { createdAt: true, detailsJson: true },
  });

  const someAccountDelivers = results.some((account) => account.problems.length === 0);

  return {
    notes: someAccountDelivers
      ? [
          "Si solo llegan mensajes de algunas personas: posiblemente la app de Meta sigue en acceso estándar y solo entrega los de personas con rol en la app. Se resuelve cuando Meta apruebe el acceso avanzado de instagram_manage_messages (Revisión de la app).",
        ]
      : [],
    recentInstagramWebhooks: webhookTraces
      .map((trace): Record<string, unknown> => ({ at: trace.createdAt.toISOString(), ...safeParse(trace.detailsJson) }))
      .filter((trace) => trace.clientId === clientId),
    appConfigured: Boolean(config),
    instagramMessagesInCrm,
    lastInstagramMessageAt: lastMessage?.createdAt.toISOString() ?? null,
    accounts: results,
  };
}

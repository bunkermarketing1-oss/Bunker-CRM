/**
 * Cliente mínimo de Meta Graph API / Marketing API.
 * Docs: https://developers.facebook.com/docs/marketing-apis
 */

import {
  META_GRAPH_TIMEOUT_MS,
  META_INSIGHTS_TIMEOUT_MS,
  META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS,
} from "@/lib/constants/integrations";
import { resolveAppBaseUrl, sanitizeHost } from "@/lib/url";

// Se reexporta para que la ruta del webhook siga importando todo lo de Meta desde aquí.
export { verifyMetaSignature } from "./meta-webhook";

export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v23.0";
const GRAPH_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

// El CRM es comercial: métricas, gestión de campañas, captura de leads y mensajería directa
// (Facebook Messenger e Instagram Direct). No se piden permisos de publicación en feed.
export const META_SCOPES = [
  "ads_read",
  "ads_management",
  "business_management",
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_ads",
  "pages_manage_metadata",
  "leads_retrieval",
  "instagram_basic",
  "instagram_manage_messages",
  // Leer y responder comentarios de Instagram desde la Bandeja.
  "instagram_manage_comments",

  "pages_messaging",
];

/**
 * Permisos extra que se piden al conectar, definidos en el servidor (variable META_EXTRA_SCOPES, separados por coma).
 * Sirven para pedir uno nuevo (p. ej. pages_manage_engagement, para responder comentarios de Facebook) SOLO cuando ya
 * está agregado a la app en Meta: si se pide un permiso que la app no tiene, Meta rechaza TODA la conexión con
 * "Invalid Scopes" y nadie puede conectar ninguna cuenta.
 */
function extraScopesFromEnv(): string[] {
  return (process.env.META_EXTRA_SCOPES ?? "")
    .split(",")
    .map((scope) => scope.trim())
    .filter((scope) => /^[a-z_]+$/.test(scope) && !META_SCOPES.includes(scope));
}

export class MetaApiError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

export function getMetaConfig(req?: Request | null) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    return null;
  }
  const baseUrl = resolveAppBaseUrl(req);
  return {
    appId,
    appSecret,
    redirectUri: `${baseUrl}/api/integrations/meta/callback`,
  };
}

async function graphFetch<T = any>(url: string, init?: RequestInit, timeoutMs: number = META_GRAPH_TIMEOUT_MS): Promise<T> {
  // Sin timeout un Graph colgado retiene el webhook (Meta reintenta) o agota el maxDuration
  // del cron; al abortar, el error deja el evento en `failed` y el cron lo reintenta.
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    // Código 190 = token inválido o expirado
    throw new MetaApiError(json.error?.message || `Meta API respondió ${res.status}`, json.error?.code);
  }
  return json as T;
}

function graphUrl(path: string, params: Record<string, string>) {
  const url = new URL(`${GRAPH_URL}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

export interface MetaProbeResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  code?: number;
}

/** Consulta de diagnóstico a Graph API: nunca lanza, devuelve la respuesta o el mensaje de error tal como lo da Meta. */
export async function probeMetaGraph(
  path: string,
  params: Record<string, string>,
  method: "GET" | "POST" = "GET",
  timeoutMs: number = META_GRAPH_TIMEOUT_MS
): Promise<MetaProbeResult> {
  try {
    return { ok: true, data: await graphFetch<unknown>(graphUrl(path, params), { method }, timeoutMs) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Error desconocido",
      code: error instanceof MetaApiError ? error.code : undefined,
    };
  }
}

/** Recorre la paginación cursor-based de Graph API. */
async function graphFetchAll<T = any>(
  path: string,
  params: Record<string, string>,
  timeoutMs: number = META_GRAPH_TIMEOUT_MS
): Promise<T[]> {
  const items: T[] = [];
  let next: string | undefined = graphUrl(path, { limit: "200", ...params });
  while (next) {
    const page: { data?: T[]; paging?: { next?: string } } = await graphFetch(next, undefined, timeoutMs);
    items.push(...(page.data || []));
    next = page.paging?.next;
  }
  return items;
}

export function buildMetaAuthUrl(
  state: string,
  redirectUriOverride?: string,
  options?: { reauthenticate?: boolean }
) {
  const cfg = getMetaConfig();
  if (!cfg) throw new Error("Meta no está configurado (META_APP_ID, META_APP_SECRET).");
  const redirectUri = sanitizeHost(redirectUriOverride || cfg.redirectUri);
  const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", cfg.appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", [...META_SCOPES, ...extraScopesFromEnv()].join(","));
  if (options?.reauthenticate) {
    url.searchParams.set("auth_type", "reauthenticate,rerequest");
  }
  return url.toString();
}

/** Intercambia el código OAuth por un token de usuario de larga duración (~60 días). */
export async function exchangeMetaCode(code: string, redirectUriOverride?: string) {
  const cfg = getMetaConfig();
  if (!cfg) throw new Error("Meta no está configurado.");
  const redirectUri = sanitizeHost(redirectUriOverride || cfg.redirectUri);

  const short = await graphFetch<{ access_token: string }>(
    graphUrl("oauth/access_token", {
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      redirect_uri: redirectUri,
      code,
    })
  );

  const long = await graphFetch<{ access_token: string; expires_in?: number }>(
    graphUrl("oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      fb_exchange_token: short.access_token,
    })
  );

  const perms = await graphFetch<{ data: { permission: string; status: string }[] }>(
    graphUrl("me/permissions", { access_token: long.access_token })
  );

  return {
    accessToken: long.access_token,
    expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null,
    grantedScopes: perms.data.filter((p) => p.status === "granted").map((p) => p.permission),
  };
}

export interface MetaAdAccount {
  id: string; // "act_123"
  name: string;
  account_status: number;
  currency: string;
}

export async function listMetaAdAccounts(token: string) {
  return graphFetchAll<MetaAdAccount>("me/adaccounts", {
    access_token: token,
    fields: "id,name,account_status,currency",
  });
}

export interface MetaPage {
  id: string;
  name: string;
  access_token: string; // token de página (no expira si deriva de un token de usuario de larga duración)
  instagram_business_account?: { id: string; username?: string };
}

export async function listMetaPages(token: string) {
  return graphFetchAll<MetaPage>("me/accounts", {
    access_token: token,
    fields: "id,name,access_token,instagram_business_account{id,username}",
  });
}

export interface MetaCampaign {
  id: string;
  name: string;
  objective?: string;
  status: string; // ACTIVE, PAUSED, DELETED, ARCHIVED
  effective_status?: string;
  daily_budget?: string; // en centavos de la moneda de la cuenta
  lifetime_budget?: string;
  start_time?: string;
  stop_time?: string;
}

export async function listMetaCampaigns(adAccountId: string, token: string) {
  return graphFetchAll<MetaCampaign>(`${adAccountId}/campaigns`, {
    access_token: token,
    fields: "id,name,objective,status,effective_status,daily_budget,lifetime_budget,start_time,stop_time",
  });
}

export interface MetaCampaignInsight {
  campaign_id: string;
  date_start: string; // YYYY-MM-DD
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  actions?: { action_type: string; value: string }[];
}

/** Insights diarios por campaña para el rango indicado (con timeout ampliado para cuentas grandes). */
export async function listMetaCampaignInsights(adAccountId: string, token: string, since: string, until: string) {
  return graphFetchAll<MetaCampaignInsight>(
    `${adAccountId}/insights`,
    {
      access_token: token,
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: "campaign_id,spend,impressions,reach,clicks,actions",
    },
    META_INSIGHTS_TIMEOUT_MS
  );
}

/**
 * Totales acumulados (`date_preset=maximum`) por campaña sin desglose diario: una sola consulta
 * liviana para que campañas pausadas de hace más de 90 días también muestren inversión, CTR y leads.
 */
export async function listMetaCampaignLifetimeInsights(adAccountId: string, token: string) {
  return graphFetchAll<MetaCampaignInsight>(
    `${adAccountId}/insights`,
    {
      access_token: token,
      level: "campaign",
      date_preset: "maximum",
      fields: "campaign_id,spend,impressions,reach,clicks,actions",
    },
    META_INSIGHTS_TIMEOUT_MS
  );
}

// Acciones que el CRM considera "conversión". Solo tipos agregados: "lead" y
// "purchase" ya incluyen sus variantes de píxel/onsite, sumarlas duplicaría.
const CONVERSION_ACTIONS = new Set([
  "lead",
  "purchase",
  "complete_registration",
  "onsite_conversion.messaging_conversation_started_7d",
]);

export function countMetaConversions(actions?: { action_type: string; value: string }[]) {
  if (!actions) return 0;
  return actions
    .filter((a) => CONVERSION_ACTIONS.has(a.action_type))
    .reduce((sum, a) => sum + (parseInt(a.value, 10) || 0), 0);
}

// ---------------------------------------------------------------------------
// Lead Ads (webhook `leadgen`)
// Docs: https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving
// ---------------------------------------------------------------------------

/** Valor de un cambio `leadgen` dentro del payload del webhook (objeto `page`). */
export interface MetaLeadgenChange {
  leadgen_id: string;
  page_id: string;
  form_id?: string;
  ad_id?: string;
  adgroup_id?: string;
  created_time?: number; // unix
}

export interface MetaTemplateElement {
  title?: string;
  subtitle?: string;
  image_url?: string;
  default_action?: { url?: string };
}

export interface MetaMessagingAttachment {
  type: string;
  payload?: {
    url?: string;
    title?: string;
    sticker_id?: number;
    elements?: MetaTemplateElement[];
    generic?: { elements?: MetaTemplateElement[] };
  };
}

export interface MetaMessagingItem {
  sender: { id: string };
  recipient: { id: string };
  timestamp: number;
  message?: {
    mid: string;
    text?: string;
    is_echo?: boolean;
    sticker_id?: number;
    reply_to?: {
      mid?: string;
      story?: { url?: string; id?: string };
    };
    attachments?: MetaMessagingAttachment[];
  };
  postback?: {
    mid?: string;
    title?: string;
    payload?: string;
  };
}

export interface MetaWebhookPayload {
  object?: string; // "page" | "instagram"
  entry?: {
    id: string;
    time: number;
    changes?: { field: string; value: MetaLeadgenChange }[];
    messaging?: MetaMessagingItem[];
  }[];
}

/** Suscribe la app a los eventos de leads y mensajería directa (requiere token de página). */
export async function subscribePageToLeadgen(pageId: string, pageToken: string) {
  const subscribe = (fields: string) =>
    graphFetch<{ success: boolean }>(
      graphUrl(`${pageId}/subscribed_apps`, { subscribed_fields: fields, access_token: pageToken }),
      { method: "POST" }
    );
  const base = "leadgen,messages,messaging_postbacks,message_echoes";
  // `feed` trae los comentarios de las publicaciones. Si Meta no lo acepta para esta Página, no se pierde lo demás.
  try {
    return await subscribe(`${base},feed`);
  } catch {
    return subscribe(base);
  }
}

/** Suscribe la cuenta de Instagram Business a los eventos de mensajería directa en Meta. */
export async function subscribeInstagramToMessaging(igAccountId: string, pageToken: string) {
  return graphFetch<{ success: boolean }>(
    graphUrl(`${igAccountId}/subscribed_apps`, {
      subscribed_fields: "messages,messaging_postbacks,message_reactions",
      access_token: pageToken,
    }),
    { method: "POST" }
  );
}

/** Responde en público a un comentario de Instagram (requiere `instagram_manage_comments` y el token de la Página). */
export async function replyToInstagramComment(commentId: string, message: string, token: string) {
  return graphFetch<{ id: string }>(
    graphUrl(`${commentId}/replies`, { message, access_token: token }),
    { method: "POST" }
  );
}

/** Responde en público a un comentario de una publicación de Facebook (requiere `pages_manage_engagement`). */
export async function replyToFacebookComment(commentId: string, message: string, token: string) {
  return graphFetch<{ id: string }>(
    graphUrl(`${commentId}/comments`, { message, access_token: token }),
    { method: "POST" }
  );
}

export interface MetaConversationSender {
  id: string;
  name?: string;
  email?: string;
}

export interface MetaConversationParticipant {
  id: string;
  username?: string;
  name?: string;
}

export interface MetaGraphGenericTemplate {
  title?: string;
  subtitle?: string;
  media_url?: string;
  image_url?: string;
  cta?: Array<{ title?: string; url?: string; type?: string }>;
}

export interface MetaConversationMessageItem {
  id: string;
  message?: string;
  created_time: string;
  from?: { id: string; name?: string; username?: string; email?: string };
  attachments?: {
    data?: Array<{
      mime_type?: string;
      name?: string;
      image_data?: { url?: string };
      video_data?: { url?: string; preview_url?: string };
      file_url?: string;
      generic_template?: MetaGraphGenericTemplate;
    }>;
  };
  shares?: {
    data?: Array<{
      id?: string;
      link?: string;
      name?: string;
      description?: string;
    }>;
  };
  story?: {
    reply_to?: { id?: string; link?: string };
    mention?: { id?: string; link?: string };
  };
  sticker?: string;
}

export interface MetaPageConversation {
  id: string;
  updated_time: string;
  snippet?: string;
  unread_count?: number;
  senders?: { data?: MetaConversationSender[] };
  participants?: { data?: MetaConversationParticipant[] };
  messages?: { data?: MetaConversationMessageItem[] };
}

/** Obtiene las conversaciones recientes de Messenger o Instagram Direct */
export async function listPageConversations(
  pageId: string,
  pageToken: string,
  limit = 25,
  platform?: "messenger" | "instagram"
) {
  const isInstagram = platform === "instagram";
  // Incluimos video_data, generic_template, shares, story y sticker para recuperar fotos, videos, reels, historias y tarjetas.
  const richFields = isInstagram
    ? "id,updated_time,snippet,unread_count,participants{id,username,name},messages.limit(8){id,message,created_time,from,attachments{image_data,video_data,file_url,mime_type,name,generic_template},shares{link,name,description},story}"
    : "id,updated_time,snippet,unread_count,senders,messages.limit(25){id,message,created_time,from,attachments{image_data,video_data,file_url,mime_type,name},shares{link,name,description},sticker}";
  const basicFields = isInstagram
    ? "id,updated_time,snippet,unread_count,participants{id,username,name},messages.limit(8){id,message,created_time,from,attachments{image_data,file_url,mime_type}}"
    : "id,updated_time,snippet,unread_count,senders,messages.limit(25){id,message,created_time,from,attachments{image_data,file_url,mime_type}}";

  const fetchWithFields = async (fields: string) => {
    const params: Record<string, string> = {
      access_token: pageToken,
      fields,
      // Instagram: Meta se demora mucho si se piden muchas conversaciones con sus mensajes anidados (daba Timeout).
      limit: isInstagram ? "6" : String(limit),
    };
    if (platform) params.platform = platform;

    const res = await graphFetch<{ data?: MetaPageConversation[] }>(
      graphUrl(`${pageId}/conversations`, params),
      undefined,
      isInstagram ? META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS : META_GRAPH_TIMEOUT_MS
    );
    return res.data || [];
  };

  try {
    const data = await fetchWithFields(richFields);
    if (data.length > 0) return data;
  } catch (err) {
    console.warn(`[META_CONVERSATIONS] Falló consulta enriquecida en ${pageId} (${platform || "default"}), reintentando básica:`, err);
    try {
      const fallbackData = await fetchWithFields(basicFields);
      if (fallbackData.length > 0) return fallbackData;
    } catch (fallbackErr) {
      console.warn(`[META_CONVERSATIONS] Falló consulta básica en ${pageId} (${platform || "default"}):`, fallbackErr);
    }
  }

  return [];
}

export interface SendMetaMessageResult {
  recipient_id: string;
  message_id: string;
}

function getMetaAttachmentType(url: string): "image" | "file" | "video" | "audio" {
  const clean = url.split("?")[0].toLowerCase();
  if (/\.(jpe?g|png|webp|gif|bmp|svg)$/.test(clean)) return "image";
  if (/\.(mp4|mov|webm)$/.test(clean)) return "video";
  if (/\.(mp3|wav|ogg|m4a)$/.test(clean)) return "audio";
  return "file";
}

/** Envía un mensaje de texto, imagen o archivo oficial a un prospecto por Facebook Messenger o Instagram Direct. */
export async function sendMetaDirectMessage(
  pageToken: string,
  recipientId: string,
  text?: string,
  imageUrl?: string
) {
  const buildBody = (extraMeta?: { messaging_type?: string; tag?: string }) => {
    const msgObj: Record<string, unknown> = {};
    if (imageUrl) {
      const attachType = getMetaAttachmentType(imageUrl);
      msgObj.attachment = {
        type: attachType,
        payload: {
          url: imageUrl,
          is_reusable: true,
        },
      };
    } else {
      msgObj.text = text || "";
    }

    return {
      recipient: { id: recipientId },
      message: msgObj,
      messaging_type: extraMeta?.messaging_type || "RESPONSE",
      ...(extraMeta?.tag ? { tag: extraMeta.tag } : {}),
    };
  };

  const postMsg = async (bodyPayload: Record<string, unknown>) => {
    return graphFetch<SendMetaMessageResult>(
      graphUrl("me/messages", { access_token: pageToken }),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      }
    );
  };

  try {
    let result = await postMsg(buildBody());

    // Si se enviaron tanto imagen como texto de acompañamiento, enviar el texto como segundo mensaje
    if (imageUrl && text && text.trim().length > 0) {
      try {
        const textResult = await postMsg({
          recipient: { id: recipientId },
          message: { text: text.trim() },
          messaging_type: "RESPONSE",
        });
        result = textResult;
      } catch (textErr) {
        console.warn("[META_SEND_TEXT_AFTER_IMAGE] No se pudo enviar el texto adicional:", textErr);
      }
    }

    return result;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const isWindowViolation =
      errMsg.includes("(#10)") ||
      errMsg.includes("fuera del período permitido") ||
      errMsg.includes("allowed window") ||
      errMsg.includes("outside") ||
      (err instanceof MetaApiError && err.code === 10);

    if (isWindowViolation) {
      // 1. Intentar con etiqueta HUMAN_AGENT (permite responder hasta 7 días si la app cuenta con el permiso)
      try {
        return await postMsg(buildBody({ messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" }));
      } catch {
        // 2. Intentar con etiqueta ACCOUNT_UPDATE como último recurso
        try {
          return await postMsg(buildBody({ messaging_type: "MESSAGE_TAG", tag: "ACCOUNT_UPDATE" }));
        } catch {
          throw new Error(
            "Meta bloqueó la respuesta (#10): Han pasado más de 24 horas desde el último mensaje del cliente. Por política de privacidad de Meta, debes esperar a que el usuario escriba nuevamente, o puedes contactarlo vía WhatsApp, SMS o llamada telefónica."
          );
        }
      }
    }
    throw err;
  }
}

export interface MetaSenderProfile {
  id?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  profile_pic?: string;
  picture?: { data?: { url?: string } };
  username?: string;
}

/** Consulta el perfil básico de un usuario remitente en Messenger o Instagram Direct. */
export async function getMetaSenderProfile(
  pageToken: string,
  senderId: string,
  isInstagram = false
): Promise<MetaSenderProfile | null> {
  if (!senderId || !pageToken) return null;

  // Intento 1: Campos completos según la red (Instagram vs Messenger)
  try {
    const fields = isInstagram
      ? "name,username,profile_pic,profile_picture_url"
      : "name,first_name,last_name,profile_pic,picture.type(large)";
    const res = await graphFetch<MetaSenderProfile & { profile_picture_url?: string }>(
      graphUrl(senderId, { fields, access_token: pageToken })
    );

    if (res) {
      if (!res.profile_pic) {
        res.profile_pic = res.profile_picture_url || res.picture?.data?.url;
      }
      if (!res.name) {
        if (res.first_name) {
          res.name = [res.first_name, res.last_name].filter(Boolean).join(" ").trim();
        } else if (res.username) {
          res.name = `@${res.username}`;
        }
      }
      return res;
    }
  } catch {
    // Continuar a fallback seguro
  }

  // Intento 2: Fallback con campos mínimos estándar
  try {
    const fallbackFields = isInstagram ? "username,profile_pic" : "first_name,last_name,picture.type(large)";
    const res = await graphFetch<MetaSenderProfile & { profile_picture_url?: string }>(
      graphUrl(senderId, { fields: fallbackFields, access_token: pageToken })
    );

    if (res) {
      if (!res.profile_pic) {
        res.profile_pic = res.profile_picture_url || res.picture?.data?.url;
      }
      if (!res.name) {
        if (res.first_name) {
          res.name = [res.first_name, res.last_name].filter(Boolean).join(" ").trim();
        } else if (res.username) {
          res.name = `@${res.username}`;
        }
      }
      return res;
    }
  } catch {
    return null;
  }

  return null;
}

export interface MetaLeadField {
  name: string;
  values: string[];
}

export interface MetaLead {
  id: string;
  created_time: string; // ISO 8601
  field_data: MetaLeadField[];
  form_id?: string;
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  campaign_id?: string;
  campaign_name?: string;
  platform?: string; // "fb" | "ig"
  is_organic?: boolean;
}

const META_LEAD_FIELDS =
  "id,created_time,field_data,form_id,ad_id,ad_name,adset_id,campaign_id,campaign_name,platform,is_organic";

export async function getMetaLead(leadgenId: string, pageToken: string) {
  return graphFetch<MetaLead>(graphUrl(leadgenId, { access_token: pageToken, fields: META_LEAD_FIELDS }));
}

export interface MetaLeadForm {
  id: string;
  name: string;
  status: string; // ACTIVE, ARCHIVED, ...
}

export async function listPageLeadForms(pageId: string, pageToken: string) {
  return graphFetchAll<MetaLeadForm>(`${pageId}/leadgen_forms`, {
    access_token: pageToken,
    fields: "id,name,status",
  });
}

/** Leads de un formulario creados después de `sinceUnix` (segundos). */
export async function listFormLeads(formId: string, pageToken: string, sinceUnix: number) {
  return graphFetchAll<MetaLead>(`${formId}/leads`, {
    access_token: pageToken,
    fields: META_LEAD_FIELDS,
    filtering: JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: sinceUnix }]),
  });
}

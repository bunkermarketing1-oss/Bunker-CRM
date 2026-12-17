import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { probeMetaGraph } from "@/lib/integrations/meta";
import { ACCOUNT_STATUS, ACCOUNT_TYPE } from "@/lib/constants/integrations";
import { LEAD_SOURCE } from "@/lib/constants/crm";
import { MESSAGE_CHANNEL, MESSAGE_DIRECTION } from "@/lib/constants/messaging";

const BATCH_SIZE = 40;
const CONCURRENCY = 5;
const PROFILE_TIMEOUT_MS = 15_000;

export interface AvatarBackfillResult {
  checked: number;
  updated: number;
  withoutPhoto: number;
  failed: number;
  /** Primer error que dio Meta, para explicar por qué no hay fotos. */
  firstError: string | null;
  remaining: number;
  /** Fecha del último contacto revisado: la siguiente tanda sigue desde ahí para no repetir los que Meta no entrega. */
  nextBefore: string | null;
}

interface ProfileLookup {
  url: string | null;
  error: string | null;
}

async function lookupProfilePicture(tokens: string[], externalId: string, isInstagram: boolean): Promise<ProfileLookup> {
  let lastError: string | null = null;
  // Cada Página tiene sus propios identificadores de usuario: si la marca tiene varias, se prueba hasta que una responda.
  for (const token of tokens) {
    const result = await probeMetaGraph(
      externalId,
      { fields: isInstagram ? "profile_pic,username" : "profile_pic,first_name,last_name", access_token: token },
      "GET",
      PROFILE_TIMEOUT_MS
    );
    if (result.ok) {
      const url = (result.data as { profile_pic?: string } | undefined)?.profile_pic ?? null;
      return { url, error: null };
    }
    lastError = result.error ?? "Error desconocido";
  }
  return { url: null, error: lastError };
}

async function lookupPictureFromComment(tokens: string[], leadId: string): Promise<string | null> {
  const comment = await prisma.message.findFirst({
    where: { leadId, channel: MESSAGE_CHANNEL.FACEBOOK_COMMENT, direction: MESSAGE_DIRECTION.INBOUND },
    orderBy: { createdAt: "desc" },
    select: { providerMsgId: true },
  });
  if (!comment?.providerMsgId) return null;
  for (const token of tokens) {
    const result = await probeMetaGraph(
      comment.providerMsgId,
      { fields: "from{picture.type(large){url}}", access_token: token },
      "GET",
      PROFILE_TIMEOUT_MS
    );
    if (result.ok) {
      const url = (result.data as { from?: { picture?: { data?: { url?: string } } } } | undefined)?.from?.picture?.data?.url;
      if (url) return url;
    }
  }
  return null;
}

/**
 * Trae de Meta la foto de perfil de los contactos de una marca que todavía no la tienen. Lo hace en tandas de 40 (lo más
 * reciente primero) para no pasar el tiempo límite; se puede repetir hasta que no queden pendientes.
 */
export async function backfillLeadAvatars(organizationId: string, clientId: string, before?: Date): Promise<AvatarBackfillResult> {
  const [pageAccounts, igAccounts] = await Promise.all(
    [ACCOUNT_TYPE.FACEBOOK_PAGE, ACCOUNT_TYPE.INSTAGRAM_BUSINESS].map((accountType) =>
      prisma.connectedAccount.findMany({
        where: { organizationId, clientId, accountType, status: ACCOUNT_STATUS.ACTIVE, accessTokenEnc: { not: null } },
        select: { accessTokenEnc: true },
      })
    )
  );
  const decrypt = (accounts: { accessTokenEnc: string | null }[]) =>
    accounts.flatMap((account) => {
      try {
        return account.accessTokenEnc ? [decryptSecret(account.accessTokenEnc)] : [];
      } catch {
        return [];
      }
    });
  const pageTokens = decrypt(pageAccounts);
  const igTokens = decrypt(igAccounts);

  const where = {
    organizationId,
    clientId,
    isDeleted: false,
    avatarUrl: null,
    externalLeadId: { not: null },
    source: { in: [LEAD_SOURCE.FACEBOOK_MESSENGER, LEAD_SOURCE.INSTAGRAM_DIRECT] },
    ...(before ? { createdAt: { lt: before } } : {}),
  };
  const [batch, total] = await Promise.all([
    prisma.lead.findMany({ where, orderBy: { createdAt: "desc" }, take: BATCH_SIZE, select: { id: true, source: true, externalLeadId: true, createdAt: true } }),
    prisma.lead.count({ where }),
  ]);

  const result: AvatarBackfillResult = { checked: batch.length, updated: 0, withoutPhoto: 0, failed: 0, firstError: null, remaining: 0, nextBefore: batch.length ? batch[batch.length - 1].createdAt.toISOString() : null };

  for (let i = 0; i < batch.length; i += CONCURRENCY) {
    await Promise.all(
      batch.slice(i, i + CONCURRENCY).map(async (lead) => {
        const isInstagram = lead.source === LEAD_SOURCE.INSTAGRAM_DIRECT;
        const tokens = isInstagram ? igTokens : pageTokens;
        if (tokens.length === 0 || !lead.externalLeadId) {
          result.failed++;
          result.firstError ??= isInstagram ? "La marca no tiene Instagram conectado." : "La marca no tiene una Página de Facebook conectada.";
          return;
        }
        let lookup = await lookupProfilePicture(tokens, lead.externalLeadId, isInstagram);
        // Quien solo comentó en la Página nunca abrió un chat, así que Meta no lo reconoce como contacto de Messenger
        // ("No matching user found"). Su foto se pide a través de su comentario.
        if (lookup.error && !isInstagram) {
          const viaComment = await lookupPictureFromComment(tokens, lead.id);
          if (viaComment) lookup = { url: viaComment, error: null };
        }
        if (lookup.error) {
          result.failed++;
          result.firstError ??= lookup.error;
        } else if (lookup.url) {
          await prisma.lead.update({ where: { id: lead.id }, data: { avatarUrl: lookup.url } });
          result.updated++;
        } else {
          result.withoutPhoto++;
        }
      })
    );
  }

  result.remaining = Math.max(0, total - batch.length);
  return result;
}

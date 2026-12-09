import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { probeMetaGraph } from "@/lib/integrations/meta";
import { ACCOUNT_STATUS, ACCOUNT_TYPE } from "@/lib/constants/integrations";
import { LEAD_SOURCE } from "@/lib/constants/crm";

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

/**
 * Trae de Meta la foto de perfil de los contactos de una marca que todavía no la tienen. Lo hace en tandas de 40 (lo más
 * reciente primero) para no pasar el tiempo límite; se puede repetir hasta que no queden pendientes.
 */
export async function backfillLeadAvatars(organizationId: string, clientId: string): Promise<AvatarBackfillResult> {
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
  };
  const [batch, total] = await Promise.all([
    prisma.lead.findMany({ where, orderBy: { createdAt: "desc" }, take: BATCH_SIZE, select: { id: true, source: true, externalLeadId: true } }),
    prisma.lead.count({ where }),
  ]);

  const result: AvatarBackfillResult = { checked: batch.length, updated: 0, withoutPhoto: 0, failed: 0, firstError: null, remaining: 0 };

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
        const lookup = await lookupProfilePicture(tokens, lead.externalLeadId, isInstagram);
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

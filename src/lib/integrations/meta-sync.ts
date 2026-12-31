import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import {
  MetaApiError,
  countMetaConversions,
  listMetaCampaignInsights,
  listMetaCampaignLifetimeInsights,
  listMetaCampaigns,
  type MetaCampaign,
  type MetaCampaignInsight,
} from "@/lib/integrations/meta";
import { ACCOUNT_STATUS, ACCOUNT_TYPE, CAMPAIGN_PLATFORM, CAMPAIGN_STATUS } from "@/lib/constants/integrations";

// Primera sincronización trae 90 días de histórico diario (en bloques de 30 días para evitar timeouts
// en cuentas con cientos de campañas); las siguientes, 30 días.
const INITIAL_SYNC_DAYS = 90;
const SYNC_DAYS = 30;
const INSIGHTS_CHUNK_DAYS = 30;

function mapCampaignStatus(c: MetaCampaign) {
  if (c.status === "ACTIVE") return CAMPAIGN_STATUS.ACTIVE;
  if (c.status === "PAUSED") return CAMPAIGN_STATUS.PAUSED;
  return CAMPAIGN_STATUS.COMPLETED; // ARCHIVED, DELETED
}

function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Parte un rango de días en ventanas de `INSIGHTS_CHUNK_DAYS` para que Meta no agote el tiempo de espera. */
function buildDateChunks(since: Date, until: Date): Array<{ since: string; until: string }> {
  const chunks: Array<{ since: string; until: string }> = [];
  const dayMs = 24 * 60 * 60 * 1000;
  let cursor = new Date(since.getTime());
  while (cursor <= until) {
    const chunkEnd = new Date(Math.min(until.getTime(), cursor.getTime() + (INSIGHTS_CHUNK_DAYS - 1) * dayMs));
    chunks.push({ since: toIsoDate(cursor), until: toIsoDate(chunkEnd) });
    cursor = new Date(chunkEnd.getTime() + dayMs);
  }
  return chunks;
}

export interface SyncSummary {
  accounts: number;
  campaigns: number;
  metricDays: number;
  errors: string[];
}

export interface SyncMetaOptions {
  /** Si se indica, solo sincroniza las cuentas publicitarias asignadas a esa marca. */
  clientId?: string | null;
}

/**
 * Sincroniza campañas, métricas diarias (90 días la primera vez en bloques de 30, luego 30) y
 * acumulados históricos (`date_preset=maximum`) de las cuentas publicitarias de Meta conectadas.
 */
export async function syncMetaIntegration(
  integrationId: string,
  options: SyncMetaOptions = {}
): Promise<SyncSummary> {
  const accounts = await prisma.connectedAccount.findMany({
    where: {
      integrationId,
      accountType: ACCOUNT_TYPE.META_AD_ACCOUNT,
      status: { not: ACCOUNT_STATUS.DISABLED },
      ...(options.clientId ? { clientId: options.clientId } : {}),
    },
  });

  const summary: SyncSummary = { accounts: 0, campaigns: 0, metricDays: 0, errors: [] };
  const until = new Date();

  for (const account of accounts) {
    if (!account.accessTokenEnc || !account.externalId) continue;
    const days = account.lastSyncAt ? SYNC_DAYS : INITIAL_SYNC_DAYS;
    const since = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);

    try {
      const token = decryptSecret(account.accessTokenEnc);
      const meta = JSON.parse(account.metadataJson || "{}");

      const remoteCampaigns = await listMetaCampaigns(account.externalId, token);
      const campaignIdByExternal = new Map<string, string>();

      for (const rc of remoteCampaigns) {
        const isDaily = Boolean(rc.daily_budget);
        const budgetCents = parseInt(rc.daily_budget || rc.lifetime_budget || "0", 10) || 0;
        const data = {
          name: rc.name,
          platform: CAMPAIGN_PLATFORM.META_ADS,
          objective: rc.objective || null,
          currency: meta.currency || null,
          budget: budgetCents / 100,
          budgetType: rc.daily_budget || rc.lifetime_budget ? (isDaily ? "daily" : "lifetime") : null,
          status: mapCampaignStatus(rc),
          startDate: rc.start_time ? new Date(rc.start_time) : null,
          endDate: rc.stop_time ? new Date(rc.stop_time) : null,
          isDemo: false,
        };

        const saved = await prisma.campaign.upsert({
          where: { connectedAccountId_externalId: { connectedAccountId: account.id, externalId: rc.id } },
          create: { ...data, organizationId: account.organizationId, connectedAccountId: account.id, externalId: rc.id },
          update: data,
        });
        campaignIdByExternal.set(rc.id, saved.id);
      }

      // Pedir insights diarios en bloques de 30 días para evitar timeouts en cuentas con 500+ campañas.
      const chunks = buildDateChunks(since, until);
      const insights: MetaCampaignInsight[] = [];
      for (const chunk of chunks) {
        const rows = await listMetaCampaignInsights(account.externalId, token, chunk.since, chunk.until);
        insights.push(...rows);
      }

      for (const row of insights) {
        const campaignId = campaignIdByExternal.get(row.campaign_id);
        if (!campaignId) continue;
        const values = {
          spend: parseFloat(row.spend || "0") || 0,
          impressions: parseInt(row.impressions || "0", 10) || 0,
          reach: parseInt(row.reach || "0", 10) || 0,
          clicks: parseInt(row.clicks || "0", 10) || 0,
          conversions: countMetaConversions(row.actions),
        };
        const date = new Date(`${row.date_start}T00:00:00.000Z`);
        await prisma.campaignMetric.upsert({
          where: { campaignId_date: { campaignId, date } },
          create: { campaignId, date, ...values },
          update: values,
        });
        summary.metricDays++;
      }

      // Acumulado histórico por campaña (`date_preset=maximum`): permite ver resultados reales
      // incluso en campañas pausadas que corrieron hace más de 90 días.
      const lifetimeByCampaign = new Map<
        string,
        { spend: number; impressions: number; reach: number; clicks: number; conversions: number }
      >();
      const lifetimeRows = await listMetaCampaignLifetimeInsights(account.externalId, token).catch(() => []);
      for (const row of lifetimeRows) {
        const campaignId = campaignIdByExternal.get(row.campaign_id);
        if (!campaignId) continue;
        lifetimeByCampaign.set(campaignId, {
          spend: parseFloat(row.spend || "0") || 0,
          impressions: parseInt(row.impressions || "0", 10) || 0,
          reach: parseInt(row.reach || "0", 10) || 0,
          clicks: parseInt(row.clicks || "0", 10) || 0,
          conversions: countMetaConversions(row.actions),
        });
      }

      // Totales de la campaña = el mayor entre el histórico de Meta (`maximum`) y la suma diaria almacenada.
      const groupedDaily = await prisma.campaignMetric.groupBy({
        by: ["campaignId"],
        where: { campaignId: { in: Array.from(campaignIdByExternal.values()) } },
        _sum: { spend: true, impressions: true, clicks: true, conversions: true },
        _max: { reach: true },
      });
      const dailyByCampaign = new Map(groupedDaily.map((g) => [g.campaignId, g]));

      for (const campaignId of Array.from(campaignIdByExternal.values())) {
        const agg = dailyByCampaign.get(campaignId);
        const life = lifetimeByCampaign.get(campaignId);
        await prisma.campaign.update({
          where: { id: campaignId },
          data: {
            spent: Math.max(agg?._sum.spend || 0, life?.spend || 0),
            impressions: Math.max(agg?._sum.impressions || 0, life?.impressions || 0),
            clicks: Math.max(agg?._sum.clicks || 0, life?.clicks || 0),
            conversions: Math.max(agg?._sum.conversions || 0, life?.conversions || 0),
            reach: Math.max(agg?._max.reach || 0, life?.reach || 0),
          },
        });
      }

      await prisma.connectedAccount.update({
        where: { id: account.id },
        data: { status: ACCOUNT_STATUS.ACTIVE, lastSyncAt: new Date() },
      });
      summary.accounts++;
      summary.campaigns += remoteCampaigns.length;
    } catch (err) {
      const expired = err instanceof MetaApiError && err.code === 190;
      const message = err instanceof Error ? err.message : "Error desconocido";
      await prisma.connectedAccount.update({
        where: { id: account.id },
        data: { status: expired ? ACCOUNT_STATUS.EXPIRED : ACCOUNT_STATUS.ERROR },
      });
      summary.errors.push(`${account.accountName}: ${message}`);
    }
  }

  return summary;
}

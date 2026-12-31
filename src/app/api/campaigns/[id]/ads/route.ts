import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireManager } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { countMetaConversions, META_GRAPH_VERSION } from "@/lib/integrations/meta";
import { META_AD_EFFECTIVE_STATUS, META_GRAPH_TIMEOUT_MS } from "@/lib/constants/integrations";
import { publicErrorMessage } from "@/lib/public-error";

export const dynamic = "force-dynamic";

interface MetaInsight {
  spend?: string;
  impressions?: string;
  clicks?: string;
  actions?: Array<{ action_type: string; value: string }>;
}

interface MetaAdCreative {
  id?: string;
  name?: string;
  title?: string;
  body?: string;
  image_url?: string;
  thumbnail_url?: string;
  video_id?: string;
  call_to_action_type?: string;
  object_story_spec?: {
    video_data?: {
      video_id?: string;
      image_url?: string;
      message?: string;
      call_to_action?: {
        type?: string;
        value?: { link?: string };
      };
    };
    link_data?: {
      name?: string;
      title?: string;
      message?: string;
      image_url?: string;
      link?: string;
      call_to_action?: {
        type?: string;
      };
    };
  };
}

interface MetaAdNode {
  id: string;
  name: string;
  status?: string;
  effective_status?: string;
  adset?: {
    id?: string;
    name?: string;
  };
  creative?: MetaAdCreative;
  insights?: {
    data?: MetaInsight[];
  };
}


interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const { user, errorResponse } = await requireManager(req);
    if (errorResponse) return errorResponse;

    const { id } = await params;

    const campaign = await prisma.campaign.findFirst({
      where: {
        id,
        organizationId: user!.organizationId,
      },
      include: {
        connectedAccount: {
          select: {
            id: true,
            accountName: true,
            externalId: true,
            accountType: true,
            accessTokenEnc: true,
            clientId: true,
          },
        },
      },
    });

    if (!campaign) {
      return NextResponse.json(
        { success: false, error: "Campaña no encontrada en su organización." },
        { status: 404 }
      );
    }

    // Aislamiento multi-tenant para usuarios del portal
    if (user!.isClientUser && campaign.connectedAccount?.clientId !== user!.clientId) {
      return NextResponse.json(
        { success: false, error: "Acceso denegado a campañas de otra empresa." },
        { status: 403 }
      );
    }

    if (!campaign.externalId || !campaign.connectedAccount?.accessTokenEnc) {
      return NextResponse.json({
        success: true,
        campaign: {
          id: campaign.id,
          name: campaign.name,
          platform: campaign.platform,
          status: campaign.status,
          currency: campaign.currency,
          budget: campaign.budget,
          spent: campaign.spent,
          conversions: campaign.conversions,
        },
        ads: [],
      });
    }

    const token = decryptSecret(campaign.connectedAccount.accessTokenEnc);

    // Consulta los anuncios, su conjunto (adset) y métricas históricas acumuladas (`date_preset(maximum)`).
    // Sin `date_preset(maximum)`, Meta solo devuelve los últimos 30 días y las campañas pausadas salen en $0.
    const fields = [
      "id",
      "name",
      "status",
      "effective_status",
      "adset{id,name}",
      "creative{id,name,title,body,image_url,thumbnail_url,video_id,call_to_action_type,object_story_spec,effective_object_story_id}",
      "insights.date_preset(maximum){spend,impressions,reach,clicks,actions}",
    ].join(",");

    const metaRes = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${campaign.externalId}/ads?fields=${encodeURIComponent(fields)}&limit=50&access_token=${encodeURIComponent(token)}`,
      { cache: "no-store", signal: AbortSignal.timeout(META_GRAPH_TIMEOUT_MS) }
    );

    const metaJson = await metaRes.json().catch(() => ({}));
    if (!metaRes.ok || metaJson?.error) {
      const metaCode = metaJson?.error?.code;
      const errorMsg =
        metaCode === 190
          ? "La sesión de Meta venció para esta cuenta publicitaria. Reconéctala en Conexiones."
          : "No pudimos consultar los anuncios en Meta en este momento. Intenta de nuevo en unos segundos.";
      return NextResponse.json({ success: false, error: errorMsg }, { status: 502 });
    }
    const rawAds: MetaAdNode[] = Array.isArray(metaJson?.data) ? metaJson.data : [];

    // Consultar información y URLs de reproducción para creativos de video
    const videoIdMap = new Map<string, { videoUrl: string | null; videoEmbedUrl: string | null }>();
    const uniqueVideoIds = Array.from(
      new Set(
        rawAds
          .map((ad) => ad.creative?.video_id || ad.creative?.object_story_spec?.video_data?.video_id)
          .filter((v): v is string => Boolean(v))
      )
    );

    if (uniqueVideoIds.length > 0) {
      await Promise.allSettled(
        uniqueVideoIds.map(async (vidId) => {
          try {
            const vidRes = await fetch(
              `https://graph.facebook.com/${META_GRAPH_VERSION}/${vidId}?fields=id,source,embed_html&access_token=${token}`,
              { cache: "no-store", signal: AbortSignal.timeout(5000) }
            );
            const vidJson = await vidRes.json();
            const source: string | null = vidJson?.source || null;
            let embedUrl: string | null = null;

            if (vidJson?.embed_html) {
              const srcMatch = (vidJson.embed_html as string).match(/src="([^"]+)"/);
              if (srcMatch && srcMatch[1]) {
                let u = srcMatch[1].replace(/&amp;/g, "&");
                if (!u.includes("autoplay=")) u += "&autoplay=1";
                if (!u.includes("show_text=")) u += "&show_text=0";
                embedUrl = u;
              }
            }

            if (!embedUrl) {
              embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
                `https://www.facebook.com/video.php?v=${vidId}`
              )}&show_text=0&autoplay=1`;
            }

            videoIdMap.set(vidId, { videoUrl: source, videoEmbedUrl: embedUrl });
          } catch {
            const fallbackEmbed = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
              `https://www.facebook.com/video.php?v=${vidId}`
            )}&show_text=0&autoplay=1`;
            videoIdMap.set(vidId, { videoUrl: null, videoEmbedUrl: fallbackEmbed });
          }
        })
      );
    }

    const ads = rawAds.map((ad) => {
      const cr = ad.creative || {};
      const oss = cr.object_story_spec || {};
      const videoData = oss.video_data || {};
      const linkData = oss.link_data || {};

      const vidId = cr.video_id || videoData.video_id || null;
      const isVideo = Boolean(vidId);
      const vidInfo = vidId ? videoIdMap.get(vidId) : null;
      const videoUrl = vidInfo?.videoUrl || null;
      const videoEmbedUrl =
        vidInfo?.videoEmbedUrl ||
        (vidId
          ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
              `https://www.facebook.com/video.php?v=${vidId}`
            )}&show_text=0&autoplay=1`
          : null);
      const imageUrl =
        videoData.image_url ||
        linkData.image_url ||
        cr.image_url ||
        cr.thumbnail_url ||
        null;
      const thumbnailUrl =
        videoData.image_url ||
        linkData.image_url ||
        cr.image_url ||
        cr.thumbnail_url ||
        null;

      const headline =
        cr.title ||
        linkData.name ||
        linkData.title ||
        cr.name ||
        ad.name;

      const body =
        cr.body ||
        videoData.message ||
        linkData.message ||
        "";

      const cta =
        cr.call_to_action_type ||
        videoData.call_to_action?.type ||
        linkData.call_to_action?.type ||
        null;

      const linkUrl =
        videoData.call_to_action?.value?.link ||
        linkData.link ||
        null;

      const insight = Array.isArray(ad.insights?.data) ? ad.insights.data[0] : null;
      const spend = insight?.spend ? parseFloat(insight.spend) : 0;
      const impressions = insight?.impressions ? parseInt(insight.impressions, 10) : 0;
      const clicks = insight?.clicks ? parseInt(insight.clicks, 10) : 0;
      const leads = insight?.actions ? countMetaConversions(insight.actions) : 0;

      return {
        id: ad.id,
        name: ad.name,
        adsetId: ad.adset?.id || null,
        adsetName: ad.adset?.name || null,
        status: (ad.effective_status || ad.status || META_AD_EFFECTIVE_STATUS.ACTIVE).toLowerCase(),
        headline,
        body,
        imageUrl,
        thumbnailUrl,
        isVideo,
        videoId: vidId,
        videoUrl,
        videoEmbedUrl,
        callToAction: cta,
        linkUrl,
        creativeId: cr.id || null,
        spend,
        impressions,
        clicks,
        leads,
      };
    });

    // Ordenar primero los anuncios con mayor inversión/entrega real para facilitar lectura
    ads.sort((a, b) => b.spend - a.spend || b.impressions - a.impressions || b.clicks - a.clicks);

    return NextResponse.json({
      success: true,
      campaign: {
        id: campaign.id,
        name: campaign.name,
        platform: campaign.platform,
        status: campaign.status,
        currency: campaign.currency,
        budget: campaign.budget,
        spent: campaign.spent,
        conversions: campaign.conversions,
      },
      ads,
    });
  } catch (error) {
    const message = publicErrorMessage(error, "Error al obtener anuncios de la campaña.");
    console.error("GET /api/campaigns/[id]/ads error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

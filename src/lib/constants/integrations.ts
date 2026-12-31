/**
 * Valores de dominio de integraciones y campañas.
 * Se guardan como texto en la base (columnas String de Prisma), así que estos objetos son
 * la única fuente de verdad: nunca escribas "meta", "active", etc. a mano en el código.
 */

type ValueOf<T> = T[keyof T];

export const INTEGRATION_PROVIDER = {
  META: "meta",
  TIKTOK: "tiktok",
  GOOGLE_ADS: "google_ads",
  TWILIO: "twilio",
} as const;
export type IntegrationProvider = ValueOf<typeof INTEGRATION_PROVIDER>;

export const INTEGRATION_STATUS = {
  CONNECTED: "connected",
  DISCONNECTED: "disconnected",
  PENDING_CREDENTIALS: "pending_credentials",
  ERROR: "error",
} as const;
export type IntegrationStatus = ValueOf<typeof INTEGRATION_STATUS>;

export const ACCOUNT_TYPE = {
  META_AD_ACCOUNT: "meta_ad_account",
  FACEBOOK_PAGE: "facebook_page",
  INSTAGRAM_BUSINESS: "instagram_business",
  TIKTOK_ADVERTISER: "tiktok_advertiser",
  WHATSAPP_BUSINESS: "whatsapp_business",
} as const;
export type AccountType = ValueOf<typeof ACCOUNT_TYPE>;

/** Valor de `object` con el que Meta identifica los eventos de WhatsApp Cloud API en el webhook. */
export const WHATSAPP_WEBHOOK_OBJECT = "whatsapp_business_account";

/** Cuentas que tienen campañas pagadas (las que ve el módulo de Campañas). */
export const AD_ACCOUNT_TYPES: AccountType[] = [ACCOUNT_TYPE.META_AD_ACCOUNT, ACCOUNT_TYPE.TIKTOK_ADVERTISER];

export const ACCOUNT_STATUS = {
  ACTIVE: "active",
  EXPIRED: "expired",
  ERROR: "error",
  DISABLED: "disabled",
} as const;
export type AccountStatus = ValueOf<typeof ACCOUNT_STATUS>;

export const CAMPAIGN_PLATFORM = {
  META_ADS: "meta_ads",
  TIKTOK: "tiktok",
  GOOGLE_ADS: "google_ads",
} as const;
export type CampaignPlatform = ValueOf<typeof CAMPAIGN_PLATFORM>;

export const CAMPAIGN_STATUS = {
  ACTIVE: "active",
  PAUSED: "paused",
  COMPLETED: "completed",
} as const;
export type CampaignStatus = ValueOf<typeof CAMPAIGN_STATUS>;

/** Estados efectivos que devuelve Meta Marketing API por anuncio (normalizados a minúsculas). */
export const META_AD_EFFECTIVE_STATUS = {
  ACTIVE: "active",
  PAUSED: "paused",
  CAMPAIGN_PAUSED: "campaign_paused",
  ADSET_PAUSED: "adset_paused",
  ARCHIVED: "archived",
  DELETED: "deleted",
  IN_PROCESS: "in_process",
  PENDING_REVIEW: "pending_review",
  WITH_ISSUES: "with_issues",
  DISAPPROVED: "disapproved",
} as const;
export type MetaAdEffectiveStatus = ValueOf<typeof META_AD_EFFECTIVE_STATUS>;

export const META_AD_STATUS_LABEL: Record<MetaAdEffectiveStatus, string> = {
  [META_AD_EFFECTIVE_STATUS.ACTIVE]: "Activo",
  [META_AD_EFFECTIVE_STATUS.PAUSED]: "Pausado",
  [META_AD_EFFECTIVE_STATUS.CAMPAIGN_PAUSED]: "Campaña pausada",
  [META_AD_EFFECTIVE_STATUS.ADSET_PAUSED]: "Conjunto pausado",
  [META_AD_EFFECTIVE_STATUS.ARCHIVED]: "Archivado",
  [META_AD_EFFECTIVE_STATUS.DELETED]: "Eliminado",
  [META_AD_EFFECTIVE_STATUS.IN_PROCESS]: "En revisión",
  [META_AD_EFFECTIVE_STATUS.PENDING_REVIEW]: "Pendiente de revisión",
  [META_AD_EFFECTIVE_STATUS.WITH_ISSUES]: "Con problemas",
  [META_AD_EFFECTIVE_STATUS.DISAPPROVED]: "Rechazado",
};

/** Traducciones amigables para los botones CTA más comunes de Meta Ads. */
export const META_AD_CTA_LABEL: Record<string, string> = {
  SIGN_UP: "Registrarse",
  LEARN_MORE: "Más información",
  SEND_WHATSAPP_MESSAGE: "Mensaje por WhatsApp",
  WHATSAPP_MESSAGE: "Mensaje por WhatsApp",
  SEND_MESSAGE: "Enviar mensaje",
  MESSAGE_PAGE: "Enviar mensaje",
  SHOP_NOW: "Comprar ahora",
  BOOK_TRAVEL: "Reservar",
  BOOK_NOW: "Reservar ahora",
  APPLY_NOW: "Postularse",
  CONTACT_US: "Contáctanos",
  GET_QUOTE: "Cotizar",
  GET_OFFER: "Obtener oferta",
  SUBSCRIBE: "Suscribirse",
  DOWNLOAD: "Descargar",
  WATCH_MORE: "Ver más",
  CALL_NOW: "Llamar ahora",
  ORDER_NOW: "Pedir ahora",
};

export const META_LEAD_EVENT_STATUS = {
  RECEIVED: "received",
  PROCESSED: "processed",
  /** Error recuperable (token, red, Meta caído): el cron lo reintenta. */
  FAILED: "failed",
  /**
   * La página no está conectada (activa) o está conectada en varias organizaciones/clientes
   * y no se puede saber de quién es el lead. El cron no lo reintenta; se reprocesa si Meta
   * lo reenvía o si el respaldo lo vuelve a ver cuando la conexión ya es única.
   */
  IGNORED: "ignored",
} as const;
export type MetaLeadEventStatus = ValueOf<typeof META_LEAD_EVENT_STATUS>;

/** Intentos máximos antes de dejar un evento `failed` para revisión manual. */
export const META_LEAD_MAX_ATTEMPTS = 5;

/**
 * Minutos sin avance para dar por muerto un evento `received` (redeploy o caída a mitad del
 * proceso). Holgado frente a lo que tarda un evento (Graph + SMS, segundos) para que el cron
 * no lo procese a la vez que el webhook que lo recibió.
 */
export const META_LEAD_STALE_RECEIVED_MINUTES = 10;

/**
 * Antigüedad máxima (según `created_time` de Meta) para mandar el SMS automático. Cubre un
 * reintento tras caída (10 min de `received` + 15 min del cron) pero deja fuera los leads
 * viejos que trae el respaldo de 48 h al conectar una página: escribirle a alguien que llenó
 * el formulario hace dos días confunde y gasta saldo.
 */
export const META_LEAD_AUTOMATION_MAX_AGE_MINUTES = 30;

/** Título de la nota que explica por qué un lead recuperado no recibió SMS automático. */
export const META_LEAD_NO_SMS_ACTIVITY_TITLE = "Lead recuperado de Meta sin SMS automático";

/** Tope por petición a Graph API: más que esto es Meta caído, no una respuesta lenta. */
export const META_GRAPH_TIMEOUT_MS = 20_000;
/** Insights de cuentas con cientos de campañas tardan más en Meta Marketing API. */
export const META_INSIGHTS_TIMEOUT_MS = 45_000;
// La lista de conversaciones de Instagram es mucho más lenta en Meta que el resto de Graph: con 20 s se cortaba
// siempre y la sincronización terminaba "sin conversaciones" sin avisar.
export const META_INSTAGRAM_CONVERSATIONS_TIMEOUT_MS = 60_000;

/** Proveedores de pauta cuyas cuentas se pueden registrar a mano (Twilio no tiene cuentas vinculables). */
export const AD_PROVIDERS = [INTEGRATION_PROVIDER.META, INTEGRATION_PROVIDER.TIKTOK, INTEGRATION_PROVIDER.GOOGLE_ADS] as const;
export type AdProvider = (typeof AD_PROVIDERS)[number];

/**
 * Tipos de cuenta válidos por proveedor: evita guardar, por ejemplo, una página de Facebook bajo
 * la integración de TikTok. Google Ads aún no tiene tipo de cuenta, así que no admite registro manual.
 */
export const ACCOUNT_TYPES_BY_PROVIDER: Record<AdProvider, readonly AccountType[]> = {
  [INTEGRATION_PROVIDER.META]: [
    ACCOUNT_TYPE.META_AD_ACCOUNT,
    ACCOUNT_TYPE.FACEBOOK_PAGE,
    ACCOUNT_TYPE.INSTAGRAM_BUSINESS,
    ACCOUNT_TYPE.WHATSAPP_BUSINESS,
  ],
  [INTEGRATION_PROVIDER.TIKTOK]: [ACCOUNT_TYPE.TIKTOK_ADVERTISER],
  [INTEGRATION_PROVIDER.GOOGLE_ADS]: [],
};

/** Nombre con el que se crea la integración la primera vez que se registra una cuenta de ese proveedor. */
export const INTEGRATION_PROVIDER_NAME: Record<IntegrationProvider, string> = {
  [INTEGRATION_PROVIDER.META]: "Meta for Business (Facebook & Instagram)",
  [INTEGRATION_PROVIDER.TIKTOK]: "TikTok for Business",
  [INTEGRATION_PROVIDER.GOOGLE_ADS]: "Google Ads",
  [INTEGRATION_PROVIDER.TWILIO]: "Twilio",
};

/** Acciones de AuditLog sobre cuentas conectadas (se consultan en el historial de auditoría). */
export const CONNECTED_ACCOUNT_AUDIT_ACTION = {
  LINKED: "connected_account_linked",
  ASSIGNED: "connected_account_assigned",
} as const;

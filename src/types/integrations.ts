import type { EnvVarStatus } from "@/types/settings";

/** Estado de Twilio leído de las variables de entorno del servidor (nunca sus valores). */
export interface TwilioEnvStatus {
  /** Account SID, Auth Token y número remitente definidos: los SMS pueden salir. */
  smsReady: boolean;
  /** Además, API Key y TwiML App definidos: se pueden hacer llamadas desde el navegador. */
  voiceReady: boolean;
  variables: EnvVarStatus[];
}

export interface TwilioWebhookUrls {
  smsInboundUrl: string;
  smsStatusUrl: string;
  voiceAppUrl: string;
  voiceInboundUrl: string;
  voiceStatusUrl: string;
}

export interface TwilioConnectionTestResult {
  connected: boolean;
  accountSid: string | null;
  accountName: string | null;
  accountStatus: string | null;
  accountType: string | null;
  phoneNumber: string | null;
  phoneFound: boolean;
  phoneCapabilities: {
    sms: boolean;
    voice: boolean;
    mms: boolean;
  } | null;
  smsReady: boolean;
  voiceReady: boolean;
  webhooks: TwilioWebhookUrls;
  /** Avisos no bloqueantes detectados en Twilio (p. ej. Geo Permissions o campaña A2P 10DLC). */
  warnings?: string[];
  error: string | null;
}

/** Cuenta conectada tal como se devuelve al navegador: sin `accessTokenEnc`. */
export interface ConnectedAccountSummary {
  id: string;
  accountName: string;
  accountType: string | null;
  externalId: string | null;
  status: string;
  clientId: string | null;
  client: { id: string; name: string } | null;
}

/** Cuenta del portafolio de la agencia que aún no tiene cliente (paso 3 del asistente). */
export interface UnassignedAccountOption {
  id: string;
  accountName: string;
  externalId: string | null;
  providerName: string;
}

/** Resultado del diagnóstico de mensajes de Instagram de una marca (GET /api/integrations/meta/diagnose). */
export interface InstagramAccountDiagnosis {
  account: string;
  status: string;
  igAccountId: string | null;
  pageId: string | null;
  pageName: string | null;
  checks: Record<string, unknown>;
  problems: string[];
}

export interface InstagramDiagnosis {
  /** Avisos francos que aplican aunque las comprobaciones salgan bien. */
  notes?: string[];
  /** Últimos avisos de Instagram que Meta envió al CRM para esta marca. */
  recentInstagramWebhooks?: Record<string, unknown>[];
  appConfigured: boolean;
  instagramMessagesInCrm: number;
  lastInstagramMessageAt: string | null;
  accounts: InstagramAccountDiagnosis[];
}

/** Número de WhatsApp Business que un token puede usar, tal como lo devuelve Meta. */
export interface WhatsAppLine {
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string | null;
  qualityRating: string | null;
  wabaId: string;
  wabaName: string | null;
  /** Marca a la que ya está vinculado en el CRM (null si está libre). */
  linkedClientId: string | null;
  linkedClientName: string | null;
}

export interface WhatsAppLinesResult {
  lines: WhatsAppLine[];
  /** El token venció o no es válido. */
  tokenError: string | null;
  /** true si el token no vence nunca (token de usuario del sistema). */
  tokenIsPermanent: boolean;
}

/** Estado real de una línea de WhatsApp ya vinculada, consultado a Meta (POST /api/integrations/whatsapp/check). */
export interface WhatsAppLineStatus {
  ok: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  /** Avisos no bloqueantes de salud en Meta (p. ej. falta método de pago o zona horaria para plantillas). */
  warnings?: string[];
  /** Si no está bien: qué pasa y cómo arreglarlo. */
  error: string | null;
}

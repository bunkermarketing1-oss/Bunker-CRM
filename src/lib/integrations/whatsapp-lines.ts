/**
 * Consultas de solo lectura a Meta para verificar y descubrir líneas de WhatsApp Business
 * antes de guardarlas. Evita vincular IDs equivocados (cuenta en vez de número) o tokens sin permiso.
 */
import { META_GRAPH_TIMEOUT_MS } from "@/lib/constants/integrations";

const GRAPH_URL = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;

type GraphResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: number };

function errorOf(result: GraphResult<unknown>): string {
  return "error" in result ? result.error : "";
}

async function graphGet<T>(path: string, bearer: string): Promise<GraphResult<T>> {
  try {
    const res = await fetch(`${GRAPH_URL}/${path}`, {
      headers: { Authorization: `Bearer ${bearer}` },
      cache: "no-store",
      signal: AbortSignal.timeout(META_GRAPH_TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
    if (!res.ok || json.error) {
      return { ok: false, error: json.error?.message || `Meta respondió ${res.status}.`, code: json.error?.code };
    }
    return { ok: true, data: json };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "No se pudo contactar a Meta." };
  }
}

export interface WhatsAppPhoneDetails {
  id: string;
  displayPhone: string;
  verifiedName: string | null;
  qualityRating: string | null;
  warnings?: string[];
}

interface RawHealthError {
  error_code?: number;
  error_description?: string;
}

interface RawHealthEntity {
  entity_type?: string;
  can_send_message?: string;
  errors?: RawHealthError[];
}

interface RawPhone {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  health_status?: {
    can_send_message?: string;
    entities?: RawHealthEntity[];
  };
}

// Códigos de salud de Meta relevantes para mensajería (se omiten 138024/138025 que son solo de llamadas SIP).
const HEALTH_WARNING_BY_CODE: Record<number, string> = {
  141006: "Falta configurar o corregir el método de pago en Meta Business Manager (bloquea plantillas iniciadas por la empresa; responder chats de 24 h sí funciona).",
  141007: "Falta configurar la zona horaria de la cuenta de WhatsApp en Meta Business Manager.",
  131042: "Hay un problema de facturación en la cuenta de WhatsApp Business en Meta.",
};

function extractHealthWarnings(raw: RawPhone): string[] {
  const entities = raw.health_status?.entities || [];
  const warnings: string[] = [];
  for (const entity of entities) {
    for (const err of entity.errors || []) {
      const code = err.error_code;
      if (!code || code === 138024 || code === 138025) continue;
      const msg = HEALTH_WARNING_BY_CODE[code] || err.error_description;
      if (msg && !warnings.includes(msg)) warnings.push(msg);
    }
  }
  return warnings;
}

function toPhoneDetails(raw: RawPhone): WhatsAppPhoneDetails {
  const warnings = extractHealthWarnings(raw);
  return {
    id: raw.id,
    displayPhone: raw.display_phone_number || raw.id,
    verifiedName: raw.verified_name ?? null,
    qualityRating: raw.quality_rating ?? null,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

const PHONE_FIELDS = "id,display_phone_number,verified_name,quality_rating";
const PHONE_FIELDS_WITH_HEALTH = `${PHONE_FIELDS},health_status`;

export type WhatsAppIdInspection =
  | { kind: "phone"; phone: WhatsAppPhoneDetails }
  | { kind: "waba"; numbers: WhatsAppPhoneDetails[] }
  | { kind: "unreachable"; error: string };

/** Dice qué es realmente un ID: el de un número de teléfono, el de una cuenta (WABA) o algo que el token no alcanza. */
export async function inspectWhatsAppId(id: string, token: string): Promise<WhatsAppIdInspection> {
  let asPhone = await graphGet<RawPhone>(`${encodeURIComponent(id)}?fields=${PHONE_FIELDS_WITH_HEALTH}`, token);
  if (!asPhone.ok) {
    asPhone = await graphGet<RawPhone>(`${encodeURIComponent(id)}?fields=${PHONE_FIELDS}`, token);
  }
  if (asPhone.ok && asPhone.data.display_phone_number) {
    return { kind: "phone", phone: toPhoneDetails(asPhone.data) };
  }
  const asWaba = await graphGet<{ data?: RawPhone[] }>(`${encodeURIComponent(id)}/phone_numbers?fields=${PHONE_FIELDS}`, token);
  if (asWaba.ok) {
    return { kind: "waba", numbers: (asWaba.data.data ?? []).map(toPhoneDetails) };
  }
  return { kind: "unreachable", error: errorOf(asPhone) || errorOf(asWaba) };
}

export interface DiscoveredWabaNumbers {
  wabaId: string;
  wabaName: string | null;
  numbers: WhatsAppPhoneDetails[];
}

export interface WhatsAppDiscovery {
  valid: boolean;
  error: string | null;
  permanent: boolean;
  wabas: DiscoveredWabaNumbers[];
}

/** Lista las cuentas de WhatsApp y sus números a los que el token tiene acceso. */
export async function discoverWhatsAppNumbers(token: string): Promise<WhatsAppDiscovery> {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  let wabaIds: string[] = [];
  let permanent = false;
  let tokenChecked = false;

  if (appId && appSecret) {
    const debug = await graphGet<{
      data?: { is_valid?: boolean; expires_at?: number; error?: { message?: string }; granular_scopes?: Array<{ scope: string; target_ids?: string[] }> };
    }>(`debug_token?input_token=${encodeURIComponent(token)}`, `${appId}|${appSecret}`);
    if (debug.ok && debug.data.data) {
      const info = debug.data.data;
      if (info.is_valid === false) {
        return { valid: false, error: info.error?.message || "El token no es válido o ya venció.", permanent: false, wabas: [] };
      }
      tokenChecked = true;
      permanent = info.expires_at === 0;
      wabaIds = Array.from(
        new Set(
          (info.granular_scopes ?? [])
            .filter((g) => g.scope.startsWith("whatsapp_business"))
            .flatMap((g) => g.target_ids ?? [])
        )
      );
    }
  }

  if (wabaIds.length === 0) {
    // Respaldo: cuentas de WhatsApp de los portafolios que el token puede ver.
    const businesses = await graphGet<{ data?: Array<{ id: string }> }>("me/businesses?fields=id", token);
    if (!businesses.ok) {
      // Token válido (puede enviar) pero Meta no le deja listar portafolios sin el permiso business_management.
      return { valid: tokenChecked, error: tokenChecked ? null : errorOf(businesses), permanent, wabas: [] };
    }
    for (const biz of businesses.data.data ?? []) {
      const owned = await graphGet<{ data?: Array<{ id: string }> }>(`${biz.id}/owned_whatsapp_business_accounts?fields=id`, token);
      if (owned.ok) wabaIds.push(...(owned.data.data ?? []).map((w) => w.id));
    }
  }

  const wabas: DiscoveredWabaNumbers[] = [];
  for (const wabaId of wabaIds) {
    const [info, numbers] = await Promise.all([
      graphGet<{ name?: string }>(`${encodeURIComponent(wabaId)}?fields=name`, token),
      graphGet<{ data?: RawPhone[] }>(`${encodeURIComponent(wabaId)}/phone_numbers?fields=${PHONE_FIELDS}`, token),
    ]);
    if (!numbers.ok) continue;
    wabas.push({
      wabaId,
      wabaName: info.ok ? info.data.name ?? null : null,
      numbers: (numbers.data.data ?? []).map(toPhoneDetails),
    });
  }
  return { valid: true, error: null, permanent, wabas };
}

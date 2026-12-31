/**
 * Limitador de tasa en memoria con ventana fija y cota máxima de entradas para evitar abuso de memoria.
 *
 * NOTA: el estado vive en el proceso Node.js (efectivo para una instancia Dokploy; si se escala
 * horizontalmente a múltiples réplicas, sustituir el almacén por Redis/Upstash).
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastSweep = now;
  buckets.forEach((bucket, key) => {
    if (bucket.resetAt <= now) buckets.delete(key);
  });
  // Si bajo un ataque DDoS siguen sobrando entradas vigentes, descarta las más antiguas.
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - Math.floor(MAX_BUCKETS * 0.8);
    let removed = 0;
    for (const key of Array.from(buckets.keys())) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Consulta si la clave sigue bajo el límite SIN consumir un intento (útil para login: solo cuenta fallos). */
export function peekRateLimit(key: string, limit: number): RateLimitResult {
  const now = Date.now();
  sweep(now);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) return { allowed: true, retryAfterSeconds: 0 };
  return {
    allowed: bucket.count < limit,
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

/** Registra un intento (ej. un login fallido) para la clave. */
export function registerAttempt(key: string, windowMs: number) {
  const now = Date.now();
  sweep(now);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    bucket.count += 1;
  }
}

/**
 * Comprueba y consume 1 intento de forma atómica en memoria (ideal para formularios públicos,
 * subidas de archivos y endpoints de IA).
 */
export function consumeRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const check = peekRateLimit(key, limit);
  if (!check.allowed) return check;
  registerAttempt(key, windowMs);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimit(key: string) {
  buckets.delete(key);
}

/**
 * IP real del cliente detrás del proxy inverso (Traefik/Dokploy): el ÚLTIMO valor de
 * X-Forwarded-For es el añadido por el proxy confiable; los anteriores los puede falsificar el cliente.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return headers.get("x-real-ip") || "unknown";
}

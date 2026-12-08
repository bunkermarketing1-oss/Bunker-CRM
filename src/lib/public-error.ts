/**
 * Mensaje de un error que es seguro mostrar al usuario. Los errores de negocio (los que escribimos en español, p. ej.
 * "Cita no encontrada") pasan tal cual; los de la base de datos, la red o el entorno (que revelan tablas, columnas,
 * consultas o servidores) se sustituyen por el mensaje genérico de la ruta. El detalle completo sigue en el registro
 * del servidor (console.error).
 */
const INTERNAL_DETAIL_PATTERN =
  /prisma|invocation|\bP\d{4}\b|unique constraint|foreign key|violates|relation ".*"|column|syntax error|ECONN|ETIMEDOUT|ENOTFOUND|socket|fetch failed|connect|timeout|supabase|postgres|database|query|SQL|JWT|token|secret|api[_ -]?key|stack|at \S+ \(/i;

export function publicErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || !error.message) return fallback;
  return INTERNAL_DETAIL_PATTERN.test(error.message) ? fallback : error.message;
}

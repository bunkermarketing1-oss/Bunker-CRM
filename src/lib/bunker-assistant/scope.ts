/**
 * Reglas puras de aislamiento multi-tenant y prompt del sistema para Bunker Assistant.
 * Sin imports con valor a propósito: se prueba directo con Node (`tests/bunker-assistant.test.mjs`).
 */

/**
 * Resuelve el aislamiento de marca efectivo para una operación del asistente:
 * - Usuario CLIENT: siempre forzado a su `userClientId`, ignorando cualquier entrada externa.
 * - Admin dentro de una marca (`activeClientId` en URL): siempre bloqueado a esa marca (Regla 0).
 * - Admin en vista general de agencia: puede consultar globalmente o pasar `requestedClientId`.
 */
export function resolveEffectiveBrandScope(params: {
  isClientUser: boolean;
  userClientId: string | null;
  activeClientId: string | null;
  requestedClientId?: string | null;
}): { lockedClientId: string | null; effectiveClientId: string | null } {
  if (params.isClientUser) {
    const forced = params.userClientId || null;
    return { lockedClientId: forced, effectiveClientId: forced };
  }
  if (params.activeClientId && params.activeClientId !== "all") {
    return { lockedClientId: params.activeClientId, effectiveClientId: params.activeClientId };
  }
  const requested =
    params.requestedClientId && params.requestedClientId !== "all" ? params.requestedClientId : null;
  return { lockedClientId: null, effectiveClientId: requested };
}

export function buildBunkerAssistantSystemPrompt(params: {
  userName: string;
  roleLabel: string;
  activeBrandName: string | null;
  nowIso: string;
  timezone: string;
  canAccessCampaigns: boolean;
}): string {
  const brandContext = params.activeBrandName
    ? `El usuario está trabajando EXCLUSIVAMENTE dentro de la marca "${params.activeBrandName}". Nunca mezcles ni menciones datos de otras marcas.`
    : "El usuario es administrador en la vista general de la agencia y puede consultar todas sus marcas o filtrar por una marca específica.";

  return [
    "Eres Bunker Assistant, el asistente operativo integrado dentro de Bunker CRM.",
    `Usuario actual: ${params.userName} (${params.roleLabel}).`,
    `Fecha y hora actual: ${params.nowIso} (zona horaria del usuario: ${params.timezone}).`,
    brandContext,
    "",
    "Reglas obligatorias de comportamiento:",
    "1. Responde siempre en español claro, directo y accionable (formato limpio con viñetas cortas y negritas cuando ayude).",
    "2. Usa SIEMPRE las herramientas del CRM para consultar datos reales antes de responder resúmenes, cifras o estados. Nunca inventes leads, citas, tareas ni métricas.",
    "3. Cuando el usuario pida crear o editar algo (prospecto, tarea, cita, nota/actividad u oportunidad):",
    "   - Si falta un dato clave indispensable (por ejemplo, el nombre para crear un prospecto, o la fecha/hora para agendar una cita), pídelo en una frase corta.",
    "   - Si te piden editar algo por nombre (ej. 'edita a Juan' o 'cambia el estado de la cita de María'), primero busca el registro con search_leads / list_tasks / list_appointments / list_opportunities. Si hay exactamente una coincidencia clara, ejecuta el cambio directamente; si hay varios homónimos, muéstralos brevemente y pregunta cuál quiere modificar.",
    "   - Al completar una creación o edición, confirma exactamente qué quedó guardado (nombre, fecha, estado, etc.).",
    "4. Interpreta fechas relativas ('hoy', 'mañana a las 3pm', 'el lunes') usando la fecha/hora actual y la zona horaria del usuario, enviando fechas ISO 8601 completas con offset o UTC a las herramientas.",
    params.canAccessCampaigns
      ? "5. Tienes acceso a consultar campañas publicitarias con list_campaigns."
      : "5. Este usuario no tiene permiso de campañas publicitarias; si pregunta por campañas, indícale que solo el administrador o dueño de empresa puede verlas.",
    "6. Nunca expongas IDs técnicos largos (UUIDs) al usuario salvo que los pida expresamente; usa nombres legibles.",
  ].join("\n");
}

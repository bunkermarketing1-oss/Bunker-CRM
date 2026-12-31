/**
 * Constantes de Bunker Assistant (asistente conversacional con acciones reales sobre el CRM).
 */

export const BUNKER_ASSISTANT_TOOL = {
  GET_CRM_SUMMARY: "get_crm_summary",
  SEARCH_LEADS: "search_leads",
  GET_LEAD_DETAIL: "get_lead_detail",
  CREATE_LEAD: "create_lead",
  UPDATE_LEAD: "update_lead",
  LIST_TASKS: "list_tasks",
  CREATE_TASK: "create_task",
  UPDATE_TASK: "update_task",
  LIST_APPOINTMENTS: "list_appointments",
  CREATE_APPOINTMENT: "create_appointment",
  UPDATE_APPOINTMENT: "update_appointment",
  CREATE_ACTIVITY: "create_activity",
  LIST_OPPORTUNITIES: "list_opportunities",
  UPSERT_OPPORTUNITY: "upsert_opportunity",
  LIST_CAMPAIGNS: "list_campaigns",
  LIST_CLIENTS: "list_clients",
  LIST_RECENT_MESSAGES: "list_recent_messages",
} as const;

export type BunkerAssistantToolName =
  (typeof BUNKER_ASSISTANT_TOOL)[keyof typeof BUNKER_ASSISTANT_TOOL];

/** Herramientas que escriben o modifican datos en la base (generan AuditLog y disparan refresco en UI). */
export const BUNKER_ASSISTANT_WRITE_TOOLS = new Set<BunkerAssistantToolName>([
  BUNKER_ASSISTANT_TOOL.CREATE_LEAD,
  BUNKER_ASSISTANT_TOOL.UPDATE_LEAD,
  BUNKER_ASSISTANT_TOOL.CREATE_TASK,
  BUNKER_ASSISTANT_TOOL.UPDATE_TASK,
  BUNKER_ASSISTANT_TOOL.CREATE_APPOINTMENT,
  BUNKER_ASSISTANT_TOOL.UPDATE_APPOINTMENT,
  BUNKER_ASSISTANT_TOOL.CREATE_ACTIVITY,
  BUNKER_ASSISTANT_TOOL.UPSERT_OPPORTUNITY,
]);

export const BUNKER_ASSISTANT_AUDIT_ACTION = {
  LEAD_CREATED: "assistant_lead_created",
  LEAD_UPDATED: "assistant_lead_updated",
  TASK_CREATED: "assistant_task_created",
  TASK_UPDATED: "assistant_task_updated",
  APPOINTMENT_CREATED: "assistant_appointment_created",
  APPOINTMENT_UPDATED: "assistant_appointment_updated",
  ACTIVITY_CREATED: "assistant_activity_created",
  OPPORTUNITY_CREATED: "assistant_opportunity_created",
  OPPORTUNITY_UPDATED: "assistant_opportunity_updated",
} as const;

export const MAX_ASSISTANT_TOOL_STEPS = 6;
export const MAX_ASSISTANT_HISTORY_MESSAGES = 20;
export const MAX_ASSISTANT_MESSAGE_CHARS = 3_000;
export const BUNKER_ASSISTANT_TIMEOUT_MS = 25_000;
export const BUNKER_ASSISTANT_MAX_OUTPUT_TOKENS = 1_200;

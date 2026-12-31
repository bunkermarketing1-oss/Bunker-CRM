/**
 * Declaraciones de herramientas (Function Calling) y reglas puras del prompt de Bunker Assistant.
 * Mantiene la lógica pura separada de Prisma para que pueda probarse directo con Node.
 */

import { APPOINTMENT_LOCATION, APPOINTMENT_STATUS } from "@/lib/constants/appointments";
import { BUNKER_ASSISTANT_TOOL } from "@/lib/constants/bunker-assistant";
import {
  ACTIVITY_OUTCOME,
  ACTIVITY_TYPE,
  LEAD_SOURCE,
  LEAD_STATUS,
  OPPORTUNITY_STATUS,
  TASK_PRIORITY,
  TASK_STATUS,
} from "@/lib/constants/crm";
import type { AiToolDeclaration } from "@/lib/integrations/ai-tools";
export { buildBunkerAssistantSystemPrompt, resolveEffectiveBrandScope } from "@/lib/bunker-assistant/scope";

const LEAD_STATUS_VALUES = Object.values(LEAD_STATUS);
const LEAD_SOURCE_VALUES = Object.values(LEAD_SOURCE);
const TASK_STATUS_VALUES = Object.values(TASK_STATUS);
const TASK_PRIORITY_VALUES = Object.values(TASK_PRIORITY);
const APPOINTMENT_STATUS_VALUES = Object.values(APPOINTMENT_STATUS);
const APPOINTMENT_LOCATION_VALUES = Object.values(APPOINTMENT_LOCATION);
const OPPORTUNITY_STATUS_VALUES = Object.values(OPPORTUNITY_STATUS);
const ACTIVITY_TYPE_VALUES = [
  ACTIVITY_TYPE.NOTE,
  ACTIVITY_TYPE.CALL,
  ACTIVITY_TYPE.MEETING,
  ACTIVITY_TYPE.EMAIL,
  ACTIVITY_TYPE.SMS,
  ACTIVITY_TYPE.WHATSAPP,
] as const;
const ACTIVITY_OUTCOME_VALUES = Object.values(ACTIVITY_OUTCOME);

export function getBunkerAssistantTools(options: {
  canAccessCampaigns: boolean;
  allowClientDirectory: boolean;
}): AiToolDeclaration[] {
  const tools: AiToolDeclaration[] = [
    {
      name: BUNKER_ASSISTANT_TOOL.GET_CRM_SUMMARY,
      description:
        "Obtiene un resumen ejecutivo real del CRM: leads totales/recientes por estado, tareas pendientes y vencidas, citas de hoy y próximos 7 días, oportunidades abiertas en el pipeline y mensajes recientes.",
      parameters: {
        type: "object",
        properties: {
          days: {
            type: "integer",
            description: "Ventana de días para métricas recientes (por defecto 7, máximo 90).",
          },
          clientName: {
            type: "string",
            description: "Nombre parcial de la marca/empresa (solo si el admin está en vista general y pidió una marca puntual).",
          },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.SEARCH_LEADS,
      description:
        "Busca prospectos (leads) en el CRM por nombre, teléfono, correo, empresa, estado o fuente. Úsalo siempre antes de editar un prospecto si no tienes su ID.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Texto libre para buscar por nombre, teléfono, correo o empresa.",
          },
          status: {
            type: "string",
            enum: LEAD_STATUS_VALUES,
            description: "Filtra por estado del prospecto.",
          },
          limit: {
            type: "integer",
            description: "Cantidad máxima de resultados (por defecto 10, máximo 25).",
          },
          clientName: {
            type: "string",
            description: "Nombre de la marca (solo en vista general de agencia).",
          },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.GET_LEAD_DETAIL,
      description:
        "Obtiene la ficha detallada de un prospecto por su ID: datos de contacto, notas, últimos mensajes, citas, tareas y actividades registradas.",
      parameters: {
        type: "object",
        properties: {
          leadId: {
            type: "string",
            description: "ID exacto del prospecto obtenido previamente con search_leads.",
          },
        },
        required: ["leadId"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.CREATE_LEAD,
      description: "Registra un nuevo cliente potencial (prospecto/lead) en el CRM.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Nombre completo del prospecto (obligatorio)." },
          phone: {
            type: "string",
            description: "Número telefónico con código de país si se conoce (ej. +573001234567 o +14691234567).",
          },
          email: { type: "string", description: "Correo electrónico del prospecto." },
          companyName: { type: "string", description: "Empresa o negocio del prospecto." },
          source: {
            type: "string",
            enum: LEAD_SOURCE_VALUES,
            description: "Canal de origen del prospecto (por defecto manual).",
          },
          status: {
            type: "string",
            enum: LEAD_STATUS_VALUES,
            description: "Estado inicial del prospecto (por defecto new).",
          },
          estimatedValue: {
            type: "number",
            description: "Valor estimado de la oportunidad en moneda del negocio.",
          },
          notes: { type: "string", description: "Notas o contexto inicial sobre el prospecto." },
          clientName: {
            type: "string",
            description: "Marca a la que pertenece el prospecto (solo si el admin está en vista general).",
          },
        },
        required: ["name"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.UPDATE_LEAD,
      description:
        "Edita datos de un prospecto existente (nombre, teléfono, correo, empresa, estado, valor estimado o notas).",
      parameters: {
        type: "object",
        properties: {
          leadId: { type: "string", description: "ID exacto del prospecto a modificar." },
          name: { type: "string", description: "Nuevo nombre del prospecto." },
          phone: { type: "string", description: "Nuevo teléfono del prospecto." },
          email: { type: "string", description: "Nuevo correo electrónico." },
          companyName: { type: "string", description: "Nueva empresa del prospecto." },
          status: { type: "string", enum: LEAD_STATUS_VALUES, description: "Nuevo estado del prospecto." },
          estimatedValue: { type: "number", description: "Nuevo valor estimado." },
          notes: {
            type: "string",
            description: "Notas actualizadas (o nota nueva si appendNotes=true).",
          },
          appendNotes: {
            type: "boolean",
            description: "Si es true, agrega `notes` al final de las notas existentes en lugar de reemplazarlas.",
          },
        },
        required: ["leadId"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.LIST_TASKS,
      description: "Lista las tareas del CRM filtradas por estado, prioridad o prospecto.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: TASK_STATUS_VALUES, description: "Estado de la tarea (por defecto pending)." },
          priority: { type: "string", enum: TASK_PRIORITY_VALUES, description: "Filtra por prioridad." },
          leadId: { type: "string", description: "Filtra tareas de un prospecto específico." },
          limit: { type: "integer", description: "Máximo de tareas a devolver (por defecto 15, máximo 30)." },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.CREATE_TASK,
      description: "Crea una nueva tarea o recordatorio comercial en el CRM.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Título corto y claro de la tarea (obligatorio)." },
          description: { type: "string", description: "Detalles adicionales de la tarea." },
          dueDateIso: { type: "string", description: "Fecha y hora límite en formato ISO 8601." },
          priority: { type: "string", enum: TASK_PRIORITY_VALUES, description: "Prioridad (por defecto medium)." },
          leadId: { type: "string", description: "ID del prospecto asociado (opcional)." },
          clientName: { type: "string", description: "Nombre de la marca (solo en vista general)." },
        },
        required: ["title"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.UPDATE_TASK,
      description: "Actualiza una tarea existente (completarla, cancelarla, cambiar título, prioridad o fecha límite).",
      parameters: {
        type: "object",
        properties: {
          taskId: { type: "string", description: "ID exacto de la tarea." },
          title: { type: "string", description: "Nuevo título." },
          description: { type: "string", description: "Nueva descripción." },
          status: { type: "string", enum: TASK_STATUS_VALUES, description: "Nuevo estado (pending, completed, cancelled)." },
          priority: { type: "string", enum: TASK_PRIORITY_VALUES, description: "Nueva prioridad." },
          dueDateIso: { type: "string", description: "Nueva fecha límite en formato ISO 8601." },
        },
        required: ["taskId"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.LIST_APPOINTMENTS,
      description: "Consulta citas agendadas en el calendario del CRM por rango de fechas, estado o prospecto.",
      parameters: {
        type: "object",
        properties: {
          fromIso: { type: "string", description: "Fecha/hora inicial ISO 8601 (opcional; por defecto hoy inicio del día)." },
          toIso: { type: "string", description: "Fecha/hora final ISO 8601 (opcional)." },
          status: { type: "string", enum: APPOINTMENT_STATUS_VALUES, description: "Filtra por estado de la cita." },
          leadId: { type: "string", description: "Filtra citas de un prospecto específico." },
          limit: { type: "integer", description: "Máximo de citas a devolver (por defecto 15)." },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.CREATE_APPOINTMENT,
      description: "Agenda una nueva cita comercial en el calendario del CRM.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Título de la cita (obligatorio)." },
          scheduledAtIso: { type: "string", description: "Fecha y hora de inicio en ISO 8601 (obligatorio)." },
          durationMinutes: { type: "integer", description: "Duración en minutos (por defecto 40)." },
          locationType: {
            type: "string",
            enum: APPOINTMENT_LOCATION_VALUES,
            description: "Modalidad: in_store, phone_call o video_call (por defecto video_call).",
          },
          locationAddress: { type: "string", description: "Dirección física o enlace de videollamada." },
          leadId: { type: "string", description: "ID del prospecto asociado (si existe en el CRM)." },
          customerName: { type: "string", description: "Nombre del cliente para la cita." },
          customerPhone: { type: "string", description: "Teléfono del cliente." },
          customerEmail: { type: "string", description: "Correo del cliente." },
          notes: { type: "string", description: "Notas internas o comentarios de la cita." },
          clientName: { type: "string", description: "Nombre de la marca (solo en vista general)." },
        },
        required: ["title", "scheduledAtIso"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.UPDATE_APPOINTMENT,
      description: "Edita, reprograma, confirma, completa o cancela una cita existente.",
      parameters: {
        type: "object",
        properties: {
          appointmentId: { type: "string", description: "ID exacto de la cita." },
          title: { type: "string", description: "Nuevo título." },
          scheduledAtIso: { type: "string", description: "Nueva fecha/hora ISO 8601." },
          durationMinutes: { type: "integer", description: "Nueva duración en minutos." },
          status: { type: "string", enum: APPOINTMENT_STATUS_VALUES, description: "Nuevo estado de la cita." },
          locationType: { type: "string", enum: APPOINTMENT_LOCATION_VALUES, description: "Nueva modalidad." },
          locationAddress: { type: "string", description: "Nueva dirección o enlace." },
          notes: { type: "string", description: "Notas internas actualizadas." },
        },
        required: ["appointmentId"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.CREATE_ACTIVITY,
      description: "Registra una nota, llamada, reunión o seguimiento en la bitácora de actividades de un prospecto.",
      parameters: {
        type: "object",
        properties: {
          leadId: { type: "string", description: "ID del prospecto al que se asocia la actividad." },
          type: { type: "string", enum: ACTIVITY_TYPE_VALUES, description: "Tipo de actividad (por defecto note)." },
          title: { type: "string", description: "Resumen corto de la actividad (obligatorio)." },
          description: { type: "string", description: "Detalle de lo conversado o acordado." },
          outcome: { type: "string", enum: ACTIVITY_OUTCOME_VALUES, description: "Resultado (completed, pending, missed)." },
        },
        required: ["title"],
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.LIST_OPPORTUNITIES,
      description: "Lista las oportunidades comerciales del pipeline con sus etapas disponibles, valores y probabilidades.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: OPPORTUNITY_STATUS_VALUES, description: "Estado: open, won o lost." },
          query: { type: "string", description: "Texto para filtrar por título o nombre de prospecto." },
          limit: { type: "integer", description: "Máximo de resultados (por defecto 15)." },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.UPSERT_OPPORTUNITY,
      description:
        "Crea una nueva oportunidad en el pipeline o actualiza una existente (cambiar etapa, valor, probabilidad o estado open/won/lost).",
      parameters: {
        type: "object",
        properties: {
          opportunityId: {
            type: "string",
            description: "Si se indica, edita esa oportunidad existente; si se omite, crea una nueva.",
          },
          title: { type: "string", description: "Título de la oportunidad (obligatorio al crear)." },
          stageName: {
            type: "string",
            description: "Nombre de la etapa del pipeline (ej. 'Calificado', 'Propuesta', 'Negociación').",
          },
          value: { type: "number", description: "Valor monetario de la oportunidad." },
          probability: { type: "integer", description: "Probabilidad de cierre de 0 a 100." },
          status: { type: "string", enum: OPPORTUNITY_STATUS_VALUES, description: "Estado: open, won o lost." },
          leadId: { type: "string", description: "ID del prospecto vinculado (opcional)." },
          clientName: { type: "string", description: "Nombre de la marca (solo en vista general)." },
        },
      },
    },
    {
      name: BUNKER_ASSISTANT_TOOL.LIST_RECENT_MESSAGES,
      description:
        "Consulta los mensajes más recientes de WhatsApp, Instagram, Facebook Messenger y SMS para resumir conversaciones activas o mensajes sin responder.",
      parameters: {
        type: "object",
        properties: {
          channel: {
            type: "string",
            enum: ["whatsapp", "instagram", "messenger", "sms"],
            description: "Filtra por canal (opcional; sin filtro trae todos los canales).",
          },
          inboundOnly: {
            type: "boolean",
            description: "Si es true, devuelve solo mensajes entrantes de prospectos.",
          },
          limit: { type: "integer", description: "Máximo de mensajes (por defecto 15, máximo 30)." },
        },
      },
    },
  ];

  if (options.canAccessCampaigns) {
    tools.push({
      name: BUNKER_ASSISTANT_TOOL.LIST_CAMPAIGNS,
      description:
        "Consulta las campañas publicitarias sincronizadas (Meta Ads / TikTok) con inversión, impresiones, clics, leads y costo por lead.",
      parameters: {
        type: "object",
        properties: {
          onlyWithSpend: {
            type: "boolean",
            description: "Si es true, devuelve solo campañas con inversión o impresiones > 0.",
          },
          limit: { type: "integer", description: "Máximo de campañas a devolver (por defecto 15)." },
        },
      },
    });
  }

  if (options.allowClientDirectory) {
    tools.push({
      name: BUNKER_ASSISTANT_TOOL.LIST_CLIENTS,
      description: "Lista las empresas/marcas activas de la organización con conteo de prospectos y oportunidades.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Filtro opcional por nombre de empresa." },
        },
      },
    });
  }

  return tools;
}

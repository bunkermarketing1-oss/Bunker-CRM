import type { AiProvider } from "@/lib/constants/ai-assistant";
import type { BunkerAssistantToolName } from "@/lib/constants/bunker-assistant";

export type AssistantMessageRole = "user" | "assistant";

export interface AssistantExecutedAction {
  tool: BunkerAssistantToolName;
  label: string;
  mutated: boolean;
  ok: boolean;
}

export interface AssistantChatMessage {
  id: string;
  role: AssistantMessageRole;
  content: string;
  actions?: AssistantExecutedAction[];
  createdAt: string;
}

export interface AssistantStatusResponse {
  success: boolean;
  aiConfigured: boolean;
  provider: AiProvider;
  model: string;
  error?: string;
}

export interface AssistantChatResponse {
  success: boolean;
  reply?: string;
  actions?: AssistantExecutedAction[];
  mutated?: boolean;
  provider?: AiProvider;
  model?: string;
  error?: string;
}

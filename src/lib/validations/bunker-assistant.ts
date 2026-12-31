import { z } from "zod";
import {
  MAX_ASSISTANT_HISTORY_MESSAGES,
  MAX_ASSISTANT_MESSAGE_CHARS,
} from "@/lib/constants/bunker-assistant";

export const bunkerAssistantChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1, "El mensaje no puede estar vacío.").max(MAX_ASSISTANT_MESSAGE_CHARS),
      })
    )
    .min(1, "Envía al menos un mensaje.")
    .max(MAX_ASSISTANT_HISTORY_MESSAGES),
  clientId: z.string().trim().optional().nullable(),
  timezone: z.string().trim().max(64).optional(),
});

export type BunkerAssistantChatInput = z.infer<typeof bunkerAssistantChatSchema>;

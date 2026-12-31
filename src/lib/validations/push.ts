import { z } from "zod";

export const pushSubscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Endpoint push inválido.")
    .refine((u) => u.startsWith("https://"), "El endpoint push debe usar HTTPS."),
  keys: z.object({
    p256dh: z.string().trim().min(10, "Clave p256dh inválida."),
    auth: z.string().trim().min(6, "Clave auth inválida."),
  }),
  sendWelcomePush: z.boolean().optional(),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().trim().url("Endpoint push inválido."),
});

export type PushSubscribeInput = z.infer<typeof pushSubscribeSchema>;

/**
 * Serialización de payloads form-urlencoded para la REST API de Twilio Voice.
 * Sin imports con alias a propósito: lógica pura que se prueba directo con Node.
 */

export type TwilioFormParamValue = string | readonly string[] | undefined;
export type TwilioFormParams = Record<string, TwilioFormParamValue>;

export const TWILIO_PARTICIPANT_CALLBACK_EVENTS = ["initiated", "ringing", "answered", "completed"] as const;

export interface ConferenceParticipantFormInput {
  from: string;
  to: string;
  statusCallback: string | null;
  timeoutSeconds: number;
  /** `true` para la pierna principal del lead; `false` para invitados en 3 vías (no cuelgan la llamada al salir). */
  endConferenceOnExit?: boolean;
  startConferenceOnEnter?: boolean;
  earlyMedia?: boolean;
  beep?: "true" | "false" | "onEnter" | "onExit";
}

/**
 * Convierte parámetros para Twilio REST en `URLSearchParams`.
 * Los arreglos se repiten con la misma clave (`StatusCallbackEvent=initiated&StatusCallbackEvent=ringing...`),
 * tal como exige Twilio para parámetros multi-valor (enviar espacios en una sola clave dispara error 21626).
 */
export function buildTwilioFormBody(params: TwilioFormParams): URLSearchParams {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) body.append(key, item);
      continue;
    }
    body.append(key, value as string);
  }
  return body;
}

/** Parámetros exactos para `POST /Conferences/{Name}/Participants.json`. */
export function buildConferenceParticipantParams(input: ConferenceParticipantFormInput): TwilioFormParams {
  return {
    From: input.from,
    To: input.to,
    EarlyMedia: input.earlyMedia === false ? "false" : "true",
    Beep: input.beep ?? "false",
    EndConferenceOnExit: input.endConferenceOnExit === false ? "false" : "true",
    StartConferenceOnEnter:
      input.startConferenceOnEnter !== undefined ? String(input.startConferenceOnEnter) : undefined,
    Timeout: String(input.timeoutSeconds),
    StatusCallback: input.statusCallback ?? undefined,
    StatusCallbackEvent: input.statusCallback ? TWILIO_PARTICIPANT_CALLBACK_EVENTS : undefined,
  };
}

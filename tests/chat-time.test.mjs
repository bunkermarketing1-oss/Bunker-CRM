import test from "node:test";
import assert from "node:assert/strict";
import { formatChatListTime } from "../src/lib/chat-time.ts";

const NOW = new Date("2026-12-31T15:30:00Z").getTime();

test("muestra Ahora cuando el mensaje tiene menos de un minuto", () => {
  assert.equal(formatChatListTime("2026-12-31T15:29:40Z", NOW), "Ahora");
});

test("muestra minutos y horas dentro del mismo día", () => {
  assert.equal(formatChatListTime("2026-12-31T15:20:00Z", NOW), "hace 10 m");
  assert.equal(formatChatListTime("2026-12-31T13:10:00Z", NOW), "hace 2 h");
});

test("muestra Ayer para mensajes del día anterior y fecha corta exacta para más antiguos", () => {
  assert.equal(formatChatListTime("2026-12-30T15:00:00Z", NOW), "Ayer");
  assert.equal(formatChatListTime("2026-12-15T15:00:00Z", NOW), "15 de dic.");
  assert.equal(formatChatListTime("2026-11-08T15:00:00Z", NOW), "8 de nov.");
});

test("devuelve cadena vacía ante fechas inválidas", () => {
  assert.equal(formatChatListTime("no-es-fecha", NOW), "");
});

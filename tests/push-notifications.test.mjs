// tests/push-notifications.test.mjs
// Pruebas unitarias de payloads de notificaciones Push nativas (mensajes nuevos y alertas de chats sin atender).
// Uso: pnpm test:push

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildInboxUrl,
  buildIncomingMessagePushPayload,
  buildUnattendedChatsPushPayload,
  truncatePushBody,
} from "../src/lib/push-payload.ts";

test("incoming message push payload includes channel, brand, sender, preview, and brand-scoped inbox URL", () => {
  const payload = buildIncomingMessagePushPayload({
    channelLabel: "WhatsApp",
    senderName: "María López",
    body: "Hola, quiero agendar una cita para mañana",
    brandName: "Workshop Carrito Naranja",
    clientId: "client-123",
    leadId: "lead-456",
  });

  assert.equal(payload.title, "Nuevo WhatsApp · Workshop Carrito Naranja");
  assert.equal(payload.body, "María López: Hola, quiero agendar una cita para mañana");
  assert.equal(payload.url, "/inbox?clientId=client-123");
  assert.equal(payload.tag, "bunker-msg-lead-456");
  assert.equal(payload.renotify, true);
});

test("unattended chats push payload formats singular and plural alerts with wait time and badgeCount", () => {
  const single = buildUnattendedChatsPushPayload({
    count: 1,
    oldestSenderName: "Carlos",
    oldestWaitLabel: "8 min",
    brandName: "Bunker Creative Agency",
    clientId: "brand-1",
  });
  assert.equal(single.title, "⏰ 1 chat sin atender · Bunker Creative Agency");
  assert.ok(single.body.includes("Carlos lleva 8 min"));
  assert.equal(single.badgeCount, 1);
  assert.equal(single.url, "/inbox?clientId=brand-1");

  const plural = buildUnattendedChatsPushPayload({
    count: 4,
    oldestSenderName: "Laura",
    oldestWaitLabel: "22 min",
  });
  assert.equal(plural.title, "⏰ 4 chats sin atender");
  assert.equal(plural.badgeCount, 4);
  assert.equal(plural.url, "/inbox");
});

test("empty or overly long message bodies are cleaned and truncated safely for mobile lock screens", () => {
  assert.equal(truncatePushBody("   "), "Envió un archivo o mensaje nuevo.");
  const longText = "a".repeat(250);
  const truncated = truncatePushBody(longText);
  assert.equal(truncated.length, 140);
  assert.ok(truncated.endsWith("…"));
  assert.equal(buildInboxUrl(null), "/inbox");
});

// tests/bunker-assistant.test.mjs
// Pruebas de aislamiento multi-tenant, alcance de marca y prompt del sistema de Bunker Assistant.
// Uso: pnpm test:bunker-assistant

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildBunkerAssistantSystemPrompt,
  resolveEffectiveBrandScope,
} from "../src/lib/bunker-assistant/scope.ts";
import {
  BUNKER_ASSISTANT_TOOL,
  BUNKER_ASSISTANT_WRITE_TOOLS,
  MAX_ASSISTANT_TOOL_STEPS,
} from "../src/lib/constants/bunker-assistant.ts";

test("a CLIENT user is always locked to their own brand even if another clientId is requested", () => {
  const scope = resolveEffectiveBrandScope({
    isClientUser: true,
    userClientId: "brand-a",
    activeClientId: "brand-b",
    requestedClientId: "brand-c",
  });
  assert.deepEqual(scope, { lockedClientId: "brand-a", effectiveClientId: "brand-a" });
});

test("an ADMIN inside a specific brand stays locked to that brand (Rule 0 isolation)", () => {
  const scope = resolveEffectiveBrandScope({
    isClientUser: false,
    userClientId: null,
    activeClientId: "brand-a",
    requestedClientId: "brand-b",
  });
  assert.deepEqual(scope, { lockedClientId: "brand-a", effectiveClientId: "brand-a" });
});

test("an ADMIN in agency overview can filter by a requested brand or query globally", () => {
  const globalScope = resolveEffectiveBrandScope({
    isClientUser: false,
    userClientId: null,
    activeClientId: null,
  });
  assert.deepEqual(globalScope, { lockedClientId: null, effectiveClientId: null });

  const targetedScope = resolveEffectiveBrandScope({
    isClientUser: false,
    userClientId: null,
    activeClientId: "all",
    requestedClientId: "brand-x",
  });
  assert.deepEqual(targetedScope, { lockedClientId: null, effectiveClientId: "brand-x" });
});

test("system prompt explicitly locks the assistant to the active brand when inside one", () => {
  const prompt = buildBunkerAssistantSystemPrompt({
    userName: "Carlos",
    roleLabel: "Dueño de empresa",
    activeBrandName: "Workshop Carrito Naranja",
    nowIso: "2026-12-31T15:00:00.000Z",
    timezone: "America/Bogota",
    canAccessCampaigns: true,
  });
  assert.ok(prompt.includes('EXCLUSIVAMENTE dentro de la marca "Workshop Carrito Naranja"'));
  assert.ok(prompt.includes("list_campaigns"));
});

test("system prompt withholds campaign access guidance for regular client advisors", () => {
  const prompt = buildBunkerAssistantSystemPrompt({
    userName: "Ana",
    roleLabel: "Asesor comercial",
    activeBrandName: "Bunker Creative Agency",
    nowIso: "2026-12-31T15:00:00.000Z",
    timezone: "America/Bogota",
    canAccessCampaigns: false,
  });
  assert.ok(prompt.includes("no tiene permiso de campañas"));
});

test("write tools set contains every mutating CRM tool and excludes read-only tools", () => {
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.CREATE_LEAD));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.UPDATE_LEAD));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.CREATE_TASK));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.UPDATE_TASK));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.CREATE_APPOINTMENT));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.UPDATE_APPOINTMENT));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.CREATE_ACTIVITY));
  assert.ok(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.UPSERT_OPPORTUNITY));

  assert.equal(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.GET_CRM_SUMMARY), false);
  assert.equal(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.SEARCH_LEADS), false);
  assert.equal(BUNKER_ASSISTANT_WRITE_TOOLS.has(BUNKER_ASSISTANT_TOOL.LIST_CAMPAIGNS), false);
  assert.ok(MAX_ASSISTANT_TOOL_STEPS >= 3 && MAX_ASSISTANT_TOOL_STEPS <= 10);
});

// tests/rate-limit.test.mjs
// Pruebas del limitador de tasa y extracción segura de IP detrás de proxy (anti-spoofing).
// Uso: pnpm test:rate-limit

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  consumeRateLimit,
  getClientIp,
  peekRateLimit,
  registerAttempt,
  resetRateLimit,
} from "../src/lib/rate-limit.ts";

test("consumeRateLimit allows up to limit requests and blocks subsequent ones with retryAfter", () => {
  const key = `test:consume:${Date.now()}`;
  assert.equal(consumeRateLimit(key, 2, 60_000).allowed, true);
  assert.equal(consumeRateLimit(key, 2, 60_000).allowed, true);
  const blocked = consumeRateLimit(key, 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  resetRateLimit(key);
  assert.equal(peekRateLimit(key, 2).allowed, true);
});

test("peekRateLimit checks without consuming attempts while registerAttempt increments count", () => {
  const key = `test:peek:${Date.now()}`;
  assert.equal(peekRateLimit(key, 1).allowed, true);
  assert.equal(peekRateLimit(key, 1).allowed, true);
  registerAttempt(key, 60_000);
  assert.equal(peekRateLimit(key, 1).allowed, false);
  resetRateLimit(key);
});

test("getClientIp takes the last proxy-appended X-Forwarded-For IP so spoofed prefixes cannot bypass limits", () => {
  const headers = new Headers({
    "x-forwarded-for": "1.2.3.4, 5.6.7.8, 190.25.10.42",
  });
  assert.equal(getClientIp(headers), "190.25.10.42");

  const fallback = new Headers({ "x-real-ip": "181.50.1.9" });
  assert.equal(getClientIp(fallback), "181.50.1.9");
});

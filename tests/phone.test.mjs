import test from "node:test";
import assert from "node:assert/strict";
import { validateAndNormalizePhone } from "../src/lib/phone.ts";

test("números de 10 dígitos sin prefijo se normalizan por defecto a Estados Unidos (+1)", () => {
  const dallas = validateAndNormalizePhone("214-317-5513");
  assert.equal(dallas.isValid, true);
  assert.equal(dallas.normalized, "+12143175513");

  const dallas2 = validateAndNormalizePhone("(469) 605-6664");
  assert.equal(dallas2.isValid, true);
  assert.equal(dallas2.normalized, "+14696056664");
});

test("números con prefijo internacional explícito (+57, +52) conservan su país real", () => {
  const colombia = validateAndNormalizePhone("+57 304 431 7806");
  assert.equal(colombia.isValid, true);
  assert.equal(colombia.normalized, "+573044317806");

  const mexico = validateAndNormalizePhone("+52 55 1234 5678");
  assert.equal(mexico.isValid, true);
  assert.equal(mexico.normalized, "+525512345678");
});

import assert from "node:assert/strict";
import test from "node:test";
import { formatTnd } from "./currency.mjs";

test("affiche les montants en DT sans décimales inutiles", () => {
  assert.match(formatTnd(18), /^18\sDT$/);
  assert.match(formatTnd(18.5), /^18[,.]5\sDT$/);
  assert.equal(formatTnd(Number.NaN), "—");
});

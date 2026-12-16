import assert from "node:assert/strict";
import test from "node:test";
import { previewDelay } from "../src/index.ts";

test("previewDelay at 20000 and 20001", () => {
  assert.equal(previewDelay(20000), 80);
  assert.equal(previewDelay(20001), 400);
});
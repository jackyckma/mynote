import assert from "node:assert/strict";
import test from "node:test";
import { expandSlashLine } from "../src/index.ts";

test("slash lines expand into markdown", () => {
  assert.match(expandSlashLine("/mermaid") ?? "", /```mermaid[\s\S]*flowchart/);
  assert.equal(expandSlashLine("/task"), "- [ ] ");
  assert.equal(expandSlashLine("  /quote"), "> ");
  assert.equal(expandSlashLine("/unknown"), null);
  assert.equal(expandSlashLine("不是指令"), null);
  assert.equal(expandSlashLine("constructor"), null);
  assert.equal(expandSlashLine("toString"), null);
  assert.equal(expandSlashLine("__proto__"), null);
});

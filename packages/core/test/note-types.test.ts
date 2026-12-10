import assert from "node:assert/strict";
import test from "node:test";
import { isKind, NOTE_TYPES } from "../src/index.ts";

test("NOTE_TYPES lists four kinds with expected fields", () => {
  const ids = NOTE_TYPES.map((entry) => entry.id);
  const fields = NOTE_TYPES.map((entry) => [...entry.fields]);
  assert.deepEqual(ids, ["note", "article", "knowledge", "task"]);
  assert.deepEqual(fields, [
    [],
    ["url", "source", "author", "published_on", "saved_on", "read_status"],
    ["topic", "source_url", "confidence"],
    ["due_on", "status", "priority"],
  ]);
});

test("isKind accepts configured ids only", () => {
  assert.equal(isKind("knowledge"), true);
  assert.equal(isKind("task"), true);
  assert.equal(isKind("blog"), false);
});
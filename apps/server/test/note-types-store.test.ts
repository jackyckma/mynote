import assert from "node:assert/strict";
import test from "node:test";
import { NoteStore, StoreError } from "../src/store.ts";

test("knowledge create with topic only leaves confidence null", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const note = store.create({
    kind: "knowledge",
    title: "知識條目",
    body: "內容",
    topic: "GraphQL",
  });
  assert.equal(note.kind, "knowledge");
  assert.equal(note.topic, "GraphQL");
  assert.equal(note.confidence, null);
  store.close();
});

test("task fields round-trip through create", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const note = store.create({
    kind: "task",
    title: "待辦",
    body: "- [ ] 項目",
    dueOn: "2026-12-31",
    status: "進行中",
    priority: "高",
  });
  assert.equal(note.dueOn, "2026-12-31");
  assert.equal(note.status, "進行中");
  assert.equal(note.priority, "高");
  store.close();
});

test("invalid kind returns StoreError 400", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  assert.throws(
    () => store.create({ kind: "blog" as "note", title: "x", body: "" }),
    (error: unknown) => error instanceof StoreError && error.status === 400,
  );
  store.close();
});

test("article derives source from url when source blank", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const note = store.create({
    kind: "article",
    title: "連結",
    body: "正文",
    url: "https://www.example.com/a",
  });
  assert.equal(note.source, "example.com");
  store.close();
});
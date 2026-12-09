import assert from "node:assert/strict";
import test from "node:test";
import { NoteStore } from "../src/store.ts";

test("create without metadata defaults to note, unread, and savedOn on creation day", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const note = store.create({ title: "簡單筆記", body: "內文" });
  assert.equal(note.kind, "note");
  assert.equal(note.readStatus, "unread");
  assert.equal(note.savedOn, note.createdAt.slice(0, 10));
  store.close();
});

test("derive source from url when source omitted; custom source survives later updates", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const created = store.create({
    title: "文章",
    body: "正文",
    url: "https://www.example.com/a",
  });
  assert.equal(created.source, "example.com");

  const renamed = store.update(created.id, { source: "自訂網站名" });
  assert.equal(renamed.source, "自訂網站名");

  const urlOnly = store.update(created.id, { url: "https://other.example.org/page" });
  assert.equal(urlOnly.source, "自訂網站名");
  store.close();
});

test("open() metadata migration is reentrant", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  store.create({ title: "遷移", body: "" });
  store.close();
  const again = NoteStore.open(":memory:", { seed: false });
  again.create({ title: "再開", body: "" });
  again.close();
});
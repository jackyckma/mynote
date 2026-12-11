import assert from "node:assert/strict";
import test from "node:test";
import { NoteStore } from "../src/store.ts";

const META_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("export and import preserve metadata fields", () => {
  const source = NoteStore.open(":memory:", { seed: false });
  source.create({
    id: META_ID,
    title: "帶欄位",
    body: "正文",
    kind: "knowledge",
    topic: "測試主題",
    sourceUrl: "https://docs.example/item",
    confidence: "中",
    url: "https://example.com/a",
    source: "自訂來源",
    author: "筆者",
    publishedOn: "2025-12-01",
    savedOn: "2025-12-02",
    readStatus: "done",
    dueOn: "2026-01-01",
    status: "完成",
    priority: "低",
  });
  const exported = source.exportAll();
  source.close();

  const target = NoteStore.open(":memory:", { seed: false });
  const { ids } = target.importTexts(exported.map((file) => file.content));
  assert.equal(ids.length, 1);
  const note = target.get(ids[0]!);
  assert.equal(note.kind, "knowledge");
  assert.equal(note.topic, "測試主題");
  assert.equal(note.sourceUrl, "https://docs.example/item");
  assert.equal(note.confidence, "中");
  assert.equal(note.url, "https://example.com/a");
  assert.equal(note.source, "自訂來源");
  assert.equal(note.author, "筆者");
  assert.equal(note.publishedOn, "2025-12-01");
  assert.equal(note.savedOn, "2025-12-02");
  assert.equal(note.readStatus, "done");
  assert.equal(note.dueOn, "2026-01-01");
  assert.equal(note.status, "完成");
  assert.equal(note.priority, "低");
  target.close();
});

test("re-import without metadata keys does not clear existing metadata", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const created = store.create({
    id: META_ID,
    title: "保留",
    body: "正文",
    kind: "task",
    dueOn: "2026-06-01",
    status: "待辦",
    priority: "高",
  });
  const minimal = exportedBodyOnly(store, created.id);
  store.importTexts([minimal]);
  const after = store.get(created.id);
  assert.equal(after.kind, "task");
  assert.equal(after.dueOn, "2026-06-01");
  assert.equal(after.status, "待辦");
  assert.equal(after.priority, "高");
  store.close();
});

function exportedBodyOnly(store: NoteStore, id: string): string {
  const note = store.get(id);
  return [
    "---",
    `id: ${note.id}`,
    `title: ${JSON.stringify(note.title)}`,
    `tags: ${JSON.stringify(note.tags)}`,
    `pinned: ${note.pinned ? "true" : "false"}`,
    "---",
    "",
    "只改內文",
  ].join("\n");
}
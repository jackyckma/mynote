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

test("import, export, import keeps every flat front matter key", () => {
  const markdown = [
    "---",
    `id: ${META_ID}`,
    `title: ${JSON.stringify("帶欄位")}`,
    "kind: knowledge",
    "column: now",
    "paper: blush",
    `tags: ${JSON.stringify(["標籤"])}`,
    "pinned: true",
    `url: ${JSON.stringify("https://example.com/a")}`,
    `source: ${JSON.stringify("自訂來源")}`,
    `author: ${JSON.stringify("筆者")}`,
    "published_on: 2025-12-01",
    "saved_on: 2025-12-02",
    "read_status: done",
    "due_on: 2026-01-01",
    `status: ${JSON.stringify("完成")}`,
    `priority: ${JSON.stringify("低")}`,
    `topic: ${JSON.stringify("測試主題")}`,
    "source_url: https://docs.example/item",
    `confidence: ${JSON.stringify("中")}`,
    "---",
    "",
    "正文",
  ].join("\n");

  const first = NoteStore.open(":memory:", { seed: false });
  first.importTexts([markdown]);
  const exported = first.exportAll();
  assert.equal(exported.length, 1);
  const content = exported[0]!.content;
  assert.match(content, /^kind: knowledge$/m);
  assert.match(content, /^published_on: 2025-12-01$/m);
  assert.match(content, /^saved_on: 2025-12-02$/m);
  assert.match(content, /^read_status: done$/m);
  assert.match(content, /^due_on: 2026-01-01$/m);
  assert.match(content, /^source_url: https:\/\/docs\.example\/item$/m);
  assert.match(content, /^confidence: "中"$/m);
  assert.doesNotMatch(content, /^metadata:/m);
  first.close();

  const second = NoteStore.open(":memory:", { seed: false });
  second.importTexts([content]);
  const again = second.exportAll()[0]!.content;
  second.close();

  const third = NoteStore.open(":memory:", { seed: false });
  third.importTexts([again]);
  const note = third.get(META_ID);
  assert.equal(note.title, "帶欄位");
  assert.equal(note.body.replace(/\s+$/, ""), "正文");
  assert.equal(note.columnKey, "now");
  assert.equal(note.paper, "blush");
  assert.deepEqual(note.tags, ["標籤"]);
  assert.equal(note.pinned, true);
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
  third.close();
});

test("a note without front matter keeps its original bytes", () => {
  const raw = "# 只有標題\n\n本文保留空白  \n";
  const store = NoteStore.open(":memory:", { seed: false });
  const { ids } = store.importTexts([raw]);
  assert.equal(store.get(ids[0]!).body, raw);
  store.close();
});

test("import rejects unknown and nested front matter instead of dropping it", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  assert.throws(
    () => store.importTexts(["---\ntitle: \"x\"\nmystery: keep\n---\n\n正文\n"]),
    /mystery/,
  );
  assert.throws(
    () => store.importTexts(["---\ntitle: \"x\"\nmetadata:\n  url: https://example.com\n---\n\n正文\n"]),
    /metadata/,
  );
  assert.equal(store.count(), 0);
  const ok = "---\ntitle: \"ok\"\ntags: []\npinned: false\n---\n\n正文\n";
  const bad = "---\ntitle: \"bad\"\nmystery: keep\n---\n\n正文\n";
  assert.throws(() => store.importTexts([ok, bad]), /mystery/);
  assert.equal(store.count(), 0);
  store.close();
});

test("import without kind is a note", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const { ids } = store.importTexts(["---\ntitle: \"x\"\ntags: []\npinned: false\n---\n\n正文\n"]);
  assert.equal(store.get(ids[0]!).kind, "note");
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
import assert from "node:assert/strict";
import test from "node:test";
import { parseNoteFile, serializeNoteFile, type NoteFile } from "../src/index.ts";

test("metadata front matter round-trips through serialize and parse", () => {
  const original: NoteFile = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    title: "元資料頁",
    body: "內文",
    columnKey: "inbox",
    paper: "cream",
    tags: ["標籤"],
    links: [],
    pinned: false,
    kind: "article",
    url: "https://example.com/post",
    source: "example.com",
    author: "作者",
    publishedOn: "2026-01-15",
    savedOn: "2026-02-01",
    readStatus: "reading",
    dueOn: "2026-03-10",
    status: "進行中",
    priority: "高",
    topic: "主題",
    sourceUrl: "https://ref.example/kb",
    confidence: "高信心",
  };
  const text = serializeNoteFile(original);
  assert.match(text, /published_on: 2026-01-15/);
  assert.match(text, /due_on: 2026-03-10/);
  assert.match(text, /source_url: https:\/\/ref\.example\/kb/);
  assert.match(text, /confidence: "高信心"/);
  const parsed = parseNoteFile(text);
  assert.equal(parsed.kind, original.kind);
  assert.equal(parsed.url, original.url);
  assert.equal(parsed.source, original.source);
  assert.equal(parsed.author, original.author);
  assert.equal(parsed.publishedOn, original.publishedOn);
  assert.equal(parsed.savedOn, original.savedOn);
  assert.equal(parsed.readStatus, original.readStatus);
  assert.equal(parsed.dueOn, original.dueOn);
  assert.equal(parsed.status, original.status);
  assert.equal(parsed.priority, original.priority);
  assert.equal(parsed.topic, original.topic);
  assert.equal(parsed.sourceUrl, original.sourceUrl);
  assert.equal(parsed.confidence, original.confidence);
  assert.doesNotMatch(text, /^metadata:/m);
  const again = parseNoteFile(serializeNoteFile(parsed));
  assert.equal(again.kind, original.kind);
  assert.equal(again.publishedOn, original.publishedOn);
  assert.equal(again.dueOn, original.dueOn);
  assert.equal(again.sourceUrl, original.sourceUrl);
  assert.equal(again.confidence, original.confidence);
});

test("notes without front matter stay byte-for-byte", () => {
  const samples = [
    "# 只有標題\n\n本文",
    "沒有標題\n保留尾端空白  \n",
    "",
    "--- 不是開頭分隔\n本文",
    "\n\n# 後到的標題\n",
    "# 標題\r\n\r\n本文",
  ];
  for (const text of samples) {
    const parsed = parseNoteFile(text);
    assert.equal(parsed.body, text);
    assert.equal(serializeNoteFile(parsed), text);
  }
});

test("parse does not default missing keys and empty metadata is omitted", () => {
  const text = serializeNoteFile({
    title: "空",
    body: "x",
    tags: [],
    links: [],
    url: "",
    publishedOn: "",
  });
  assert.match(text, /^kind: note$/m);
  assert.doesNotMatch(text, /^url:/m);
  assert.doesNotMatch(text, /^published_on:/m);
  assert.doesNotMatch(text, /^metadata:/m);
  const parsed = parseNoteFile("---\ntitle: \"缺鍵\"\ntags: []\npinned: false\n---\n\n正文\n");
  assert.equal(parsed.kind, undefined);
  assert.equal(parsed.url, undefined);
  assert.equal(parsed.publishedOn, undefined);
  assert.equal(parsed.sourceUrl, undefined);
  assert.equal(parsed.confidence, undefined);
});

test("unknown and nested front matter keys are rejected", () => {
  assert.throws(
    () => parseNoteFile("---\ntitle: \"x\"\nmystery: keep\n---\n\n正文\n"),
    /不支援的 front matter 鍵：mystery/,
  );
  assert.throws(
    () => parseNoteFile("---\ntitle: \"x\"\nmetadata:\n  url: https://example.com\n---\n\n正文\n"),
    /不支援的 front matter 鍵：metadata/,
  );
  assert.throws(
    () => parseNoteFile("---\ntitle: \"x\"\nurl: \"https://example.com\"\n  token: secret\n---\n\n正文\n"),
    /不支援巢狀 front matter：token/,
  );
});
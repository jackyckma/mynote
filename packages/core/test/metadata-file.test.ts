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
});
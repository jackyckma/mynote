import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStoredZip,
  crc32Text,
  extractTasks,
  extractWikilinks,
  parseNoteFile,
  readStoredZip,
  segmentNote,
  serializeNoteFile,
  setTaskDone,
} from "../src/index.ts";

test("task lines toggle without touching the rest of the note", () => {
  const source = "前言\n- [ ] 買紙\n- [x] 寫下\n結尾";
  assert.deepEqual(extractTasks(source).map((task) => [task.line, task.done, task.text]), [
    [1, false, "買紙"],
    [2, true, "寫下"],
  ]);
  assert.equal(setTaskDone(source, 1, true), "前言\n- [x] 買紙\n- [x] 寫下\n結尾");
  assert.equal(setTaskDone(source, 0, true), source);
});

test("wikilinks keep the title and ignore the alias", () => {
  assert.deepEqual(extractWikilinks("見 [[第二張]] 與 [[第二張|別名]]，還有 [[看板#欄]]。"), ["第二張", "看板"]);
});

test("segmenter pulls mermaid and tasks out of the prose", () => {
  const blocks = segmentNote("# 題\n\n- [ ] 一項\n\n```mermaid\nflowchart LR\n  A-->B\n```\n\n尾");
  assert.deepEqual(blocks.map((block) => block.type), ["markdown", "task", "markdown", "mermaid", "markdown"]);
  assert.equal(blocks[3].type === "mermaid" ? blocks[3].text : "", "flowchart LR\n  A-->B");
});

test("markdown file round-trips title, tags, and manual links", () => {
  const file = serializeNoteFile({
    id: "11111111-1111-4111-8111-111111111111",
    title: "花頁",
    body: "內文 [[第二張]]\n",
    columnKey: "now",
    paper: "blush",
    tags: ["花", "今日"],
    links: [{ to: "33333333-3333-4333-8333-333333333333", kind: "related" }],
    pinned: true,
  });
  const parsed = parseNoteFile(file);
  assert.equal(parsed.title, "花頁");
  assert.equal(parsed.columnKey, "now");
  assert.equal(parsed.paper, "blush");
  assert.deepEqual(parsed.tags, ["花", "今日"]);
  assert.deepEqual(parsed.links, [{ to: "33333333-3333-4333-8333-333333333333", kind: "related" }]);
  assert.equal(parsed.pinned, true);
  assert.match(parsed.body, /第二張/);
});

test("a heading becomes the title when there is no front matter", () => {
  assert.equal(parseNoteFile("# 只有標題\n\n本文").title, "只有標題");
});

test("stored zip is readable and the crc of a known string is stable", () => {
  assert.equal(crc32Text("123456789"), 0xcbf43926);
  const zipped = buildStoredZip([
    { name: "花頁.md", text: "你好" },
    { name: "tasks.md", text: "- [ ] 一項" },
  ]);
  assert.equal(new DataView(zipped.buffer).getUint16(6, true) & 0x0800, 0x0800);
  assert.deepEqual(readStoredZip(zipped), [
    { name: "花頁.md", text: "你好" },
    { name: "tasks.md", text: "- [ ] 一項" },
  ]);
});

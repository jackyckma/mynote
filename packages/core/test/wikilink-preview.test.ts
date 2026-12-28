import assert from "node:assert/strict";
import test from "node:test";
import { noteIdForWikilinkTitle, splitWikilinks } from "../src/index.ts";

test("splitWikilinks leaves plain text as one segment", () => {
  assert.deepEqual(splitWikilinks("只是普通段落。"), [{ kind: "text", text: "只是普通段落。" }]);
});

test("splitWikilinks splits prose around a wikilink", () => {
  assert.deepEqual(splitWikilinks("見 [[第二張]] 結尾。"), [
    { kind: "text", text: "見 " },
    { kind: "wikilink", title: "第二張", label: "第二張" },
    { kind: "text", text: " 結尾。" },
  ]);
});

test("splitWikilinks leaves wikilink syntax inside inline code as plain text", () => {
  const segments = splitWikilinks("用 `[[第二張]]` 當範例。");
  assert.equal(segments.some((segment) => segment.kind === "wikilink"), false);
  assert.equal(
    segments.map((segment) => (segment.kind === "text" ? segment.text : "")).join(""),
    "用 `[[第二張]]` 當範例。",
  );
});

test("splitWikilinks uses alias as label and strips block anchor from title", () => {
  assert.deepEqual(splitWikilinks("[[看板#欄]] 與 [[第二張|別名]]"), [
    { kind: "wikilink", title: "看板", label: "看板" },
    { kind: "text", text: " 與 " },
    { kind: "wikilink", title: "第二張", label: "別名" },
  ]);
});

test("noteIdForWikilinkTitle picks the newest matching title", () => {
  const notes = [
    { id: "old", title: "標本", updatedAt: "2026-01-01T00:00:00.000Z" },
    { id: "new", title: "標本", updatedAt: "2026-06-01T00:00:00.000Z" },
  ];
  assert.equal(noteIdForWikilinkTitle(notes, "標本"), "new");
  assert.equal(noteIdForWikilinkTitle(notes, "標本", "new"), "old");
  assert.equal(noteIdForWikilinkTitle(notes, "沒有"), null);
});
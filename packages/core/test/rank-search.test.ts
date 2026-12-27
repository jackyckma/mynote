import assert from "node:assert/strict";
import test from "node:test";
import { rankNoteSearch } from "../src/index.ts";

test("rankNoteSearch puts title match ahead when both notes match the query in body", () => {
  const notes = [
    { id: "a", title: "抽屜筆記", snippet: "提到標本與窗台" },
    { id: "b", title: "標本保存要點", snippet: "標本保存方式" },
    { id: "c", title: "另一張抽屜", snippet: "第 3 則。提到標本" },
  ];
  const ranked = rankNoteSearch(notes, "標本");
  assert.equal(ranked[0].id, "b");
  assert.deepEqual(
    ranked.map((note) => note.id),
    ["b", "a", "c"],
  );
});
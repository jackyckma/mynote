import assert from "node:assert/strict";
import test from "node:test";
import { applySuggestion, fakeAssistant } from "../src/assistant.ts";

test("fakeAssistant suggests format, tags, links, and title", async () => {
  const suggestion = await fakeAssistant.suggest({
    title: "未命名",
    body: "# 專案啟動\n會議記錄：週一討論。  \n相關筆記 Product roadmap\n",
    tags: [],
    notes: [
      { id: "a", title: "Product roadmap" },
      { id: "b", title: "雜項" },
    ],
  });
  assert.ok(suggestion.format?.includes("會議記錄"));
  assert.deepEqual(suggestion.tags, ["會議"]);
  assert.deepEqual(suggestion.links, ["Product roadmap"]);
  assert.equal(suggestion.title, "專案啟動");
  assert.equal(suggestion.clean, null);
});

test("fakeAssistant clean removes Advertisement line", async () => {
  const body = "正文\nAdvertisement\n結尾\n";
  const suggestion = await fakeAssistant.suggest({
    title: "網頁剪藏",
    body,
    tags: [],
    notes: [],
  });
  assert.ok(suggestion.clean);
  assert.ok(!suggestion.clean.includes("Advertisement"));
  assert.match(suggestion.clean, /正文/);
  assert.match(suggestion.clean, /結尾/);
});

test("applySuggestion links part does not change title", async () => {
  const note = { title: "保持標題", body: "見 Product roadmap\n", tags: [] as string[] };
  const suggestion = await fakeAssistant.suggest({
    title: note.title,
    body: note.body,
    tags: note.tags,
    notes: [{ id: "x", title: "Product roadmap" }],
  });
  const updated = applySuggestion(note, suggestion, "links");
  assert.equal(updated.title, "保持標題");
  assert.match(updated.body, /\[\[Product roadmap\]\]/);
});

test("format null when body already normalized", async () => {
  const body = "穩定\n";
  const suggestion = await fakeAssistant.suggest({
    title: "t",
    body,
    tags: [],
    notes: [],
  });
  assert.equal(suggestion.format, null);
});
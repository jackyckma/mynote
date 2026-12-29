import assert from "node:assert/strict";
import test from "node:test";
import {
  escapeHtml,
  noteIdForWikilinkTitle,
  splitWikilinks,
  wikilinkPreviewMarkup,
} from "../src/index.ts";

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

test("splitWikilinks leaves wikilink syntax inside fenced code as plain text", () => {
  const source = "```\n[[第二張]]\n```";
  const segments = splitWikilinks(source);
  assert.equal(segments.some((segment) => segment.kind === "wikilink"), false);
  assert.equal(segments.map((segment) => (segment.kind === "text" ? segment.text : "")).join(""), source);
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

test("noteIdForWikilinkTitle still finds a note after the sidebar filter hides it", () => {
  const vault = [
    { id: "target", title: "第二張", updatedAt: "2026-06-01T00:00:00.000Z" },
    { id: "other", title: "今天的紙", updatedAt: "2026-06-02T00:00:00.000Z" },
  ];
  const filteredSidebar = vault.filter((note) => note.title.includes("今天"));
  assert.equal(noteIdForWikilinkTitle(filteredSidebar, "第二張"), null);
  assert.equal(noteIdForWikilinkTitle(vault, "第二張"), "target");
});

test("noteIdForWikilinkTitle resolves sticky preview against the full vault list", () => {
  const stickyOpen = { id: "from", title: "歡迎寫在自己的紙上", updatedAt: "2026-06-03T00:00:00.000Z" };
  const vault = [
    stickyOpen,
    { id: "target", title: "第二張", updatedAt: "2026-06-01T00:00:00.000Z" },
  ];
  assert.equal(noteIdForWikilinkTitle(vault, "第二張", stickyOpen.id), "target");
});

test("wikilinkPreviewMarkup renders a resolved link as a button", () => {
  const html = wikilinkPreviewMarkup("第二張", "第二張", "note-2", true);
  assert.match(html, /<button type="button" class="wikilink" data-wikilink="第二張">第二張<\/button>/);
});

test("wikilinkPreviewMarkup keeps unresolved links as text with a missing note", () => {
  const html = wikilinkPreviewMarkup("沒有這張", "沒有這張", null, true);
  assert.match(html, /\[\[沒有這張\]\]/);
  assert.match(html, /沒有這張紙/);
  assert.doesNotMatch(html, /<button/);
  assert.doesNotMatch(html, /data-wikilink/);
});

test("wikilinkPreviewMarkup does not mark missing when the surface has no resolver", () => {
  const html = wikilinkPreviewMarkup("第二張", "第二張", null, false);
  assert.equal(html, "[[第二張]]");
});

test("wikilinkPreviewMarkup escapes link text so it cannot inject HTML", () => {
  const payload = `"><img src=x onerror=alert(1)>`;
  const resolved = wikilinkPreviewMarkup(payload, payload, "note-x", true);
  const missing = wikilinkPreviewMarkup(payload, payload, null, true);
  const plain = wikilinkPreviewMarkup(payload, payload, null, false);
  for (const html of [resolved, missing, plain]) {
    assert.doesNotMatch(html, /<img/i);
    assert.doesNotMatch(html, /<script/i);
    assert.match(html, /&lt;img/);
    assert.equal(html.includes(payload), false);
  }
  assert.match(resolved, /data-wikilink="&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;"/);
  assert.equal(escapeHtml(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
});

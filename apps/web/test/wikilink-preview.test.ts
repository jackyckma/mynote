import assert from "node:assert/strict";
import test from "node:test";
import { renderNoteMarkdown, renderTaskWikilinkHtml } from "../src/note-markdown.ts";

const vault: Record<string, string> = { 第二張: "note-2", 保存步驟: "note-steps" };

function resolve(title: string): string | null {
  return vault[title] ?? null;
}

test("preview keeps headings and lists when a paragraph also has a wikilink", () => {
  const html = renderNoteMarkdown("# 保存步驟\n\n- 清單裡連到 [[第二張]]\n", resolve);
  assert.match(html, /<h1[^>]*>保存步驟<\/h1>/);
  assert.match(html, /<li>/);
  assert.match(html, /data-wikilink="第二張"/);
  assert.doesNotMatch(html, /# 保存步驟/);
  assert.doesNotMatch(html, /- 清單裡連到/);
});

test("preview leaves seed-style inline code wikilinks as code", () => {
  const html = renderNoteMarkdown("用 `[[第二張]]` 連到另一張紙。", resolve);
  assert.match(html, /<code>/);
  assert.match(html, /\[\[第二張\]\]/);
  assert.doesNotMatch(html, /data-wikilink/);
});

test("preview resolves a real wikilink to a clickable button", () => {
  const html = renderNoteMarkdown("見 [[第二張]]。", resolve);
  assert.match(html, /<button[^>]*data-wikilink="第二張"[^>]*>第二張<\/button>/);
});

test("preview shows missing copy for an unresolved wikilink", () => {
  const html = renderNoteMarkdown("見 [[沒有這張]]。", resolve);
  assert.match(html, /wikilink-missing/);
  assert.match(html, /沒有這張紙/);
  assert.doesNotMatch(html, /<button/);
});

test("preview without a resolver leaves brackets as text", () => {
  const html = renderNoteMarkdown("見 [[第二張]]。");
  assert.match(html, /\[\[第二張\]\]/);
  assert.doesNotMatch(html, /data-wikilink/);
  assert.doesNotMatch(html, /沒有這張紙/);
});

test("preview escapes hostile wikilink text", () => {
  const html = renderNoteMarkdown('見 [["><img src=x onerror=alert(1)>]]。', () => "note-x");
  assert.doesNotMatch(html, /<img/i);
  assert.match(html, /&lt;img/);
  assert.match(html, /data-wikilink="/);
});

test("task text renders a resolved wikilink as a clickable button", () => {
  const html = renderTaskWikilinkHtml("見 [[第二張]]", resolve);
  assert.match(html, /<button[^>]*data-wikilink="第二張"[^>]*>第二張<\/button>/);
  assert.match(html, /^見 /);
});

test("task text keeps unresolved wikilinks safe and marked missing", () => {
  const html = renderTaskWikilinkHtml('見 [["><img src=x onerror=alert(1)>]]', resolve);
  assert.match(html, /wikilink-missing/);
  assert.match(html, /沒有這張紙/);
  assert.doesNotMatch(html, /<img/i);
  assert.doesNotMatch(html, /<button/);
});

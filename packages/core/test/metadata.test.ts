import assert from "node:assert/strict";
import test from "node:test";
import { deriveSource, isKind, isReadStatus } from "../src/index.ts";

test("deriveSource returns hostname without leading www", () => {
  assert.equal(deriveSource("https://example.com/path"), "example.com");
  assert.equal(deriveSource("https://www.example.com/a"), "example.com");
  assert.equal(deriveSource("https://blog.example.com/post"), "blog.example.com");
});

test("deriveSource is empty for blank or invalid URLs", () => {
  assert.equal(deriveSource(""), "");
  assert.equal(deriveSource("   "), "");
  assert.equal(deriveSource("not-a-url"), "");
});

test("isKind and isReadStatus accept only known values", () => {
  assert.equal(isKind("note"), true);
  assert.equal(isKind("article"), true);
  assert.equal(isKind("knowledge"), true);
  assert.equal(isKind("task"), true);
  assert.equal(isKind("blog"), false);

  assert.equal(isReadStatus("unread"), true);
  assert.equal(isReadStatus("reading"), true);
  assert.equal(isReadStatus("done"), true);
  assert.equal(isReadStatus("archived"), false);
});
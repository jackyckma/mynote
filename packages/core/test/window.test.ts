import assert from "node:assert/strict";
import test from "node:test";
import { windowSlice } from "../src/index.ts";

test("windowSlice on 500 items", () => {
  const items = Array.from({ length: 500 }, (_, index) => index);
  const head = windowSlice(items, 0, 40);
  assert.equal(head.length, 40);
  assert.equal(head[0], 0);
  assert.equal(head[39], 39);

  const tail = windowSlice(items, 480, 40);
  assert.equal(tail.length, 20);
  assert.equal(tail[0], 480);
  assert.equal(tail[19], 499);
});

test("windowSlice clamps start and empty past end", () => {
  assert.deepEqual(windowSlice([1, 2, 3], -5, 10), [1, 2, 3]);
  assert.deepEqual(windowSlice([1, 2, 3], 3, 10), []);
});
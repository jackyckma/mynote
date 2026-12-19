import assert from "node:assert/strict";
import test from "node:test";
import { LocalVault } from "../src/vault.ts";
import { NoteStore } from "../src/store.ts";

test("LocalVault.put persists title and kind in NoteStore", async () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const vault = new LocalVault(store);

  const saved = await vault.put({
    title: "測試文章",
    body: "內文",
    frontmatter: { kind: "article" },
  });

  const fromStore = store.get(saved.id);
  assert.equal(fromStore.title, "測試文章");
  assert.equal(fromStore.kind, "article");

  store.close();
});
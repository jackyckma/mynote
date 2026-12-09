import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { NoteStore } from "../src/store.ts";

test("full text search returns only the note that contains the word, with that word in the snippet", async () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const application = createApp(store, { token: null });
  await application.request("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "花園", body: "今天看到紫藤花開了" }),
  });
  await application.request("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "廚房", body: "只寫了採買清單" }),
  });
  const response = await application.request("/api/notes?q=" + encodeURIComponent("紫藤花"));
  const notes = await response.json() as { title: string; snippet: string }[];
  assert.deepEqual(notes.map((note) => note.title), ["花園"]);
  assert.match(notes[0].snippet, /紫藤花/);
  store.close();
});

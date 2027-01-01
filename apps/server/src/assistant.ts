import { fakeAssistant, type AssistantSuggestion } from "@mynote/core";
import { NoteStore } from "./store.ts";

export async function suggestForNote(store: NoteStore, id: string): Promise<AssistantSuggestion> {
  const note = store.get(id);
  const notes = store.list()
    .filter((summary) => summary.id !== id)
    .map((summary) => ({ id: summary.id, title: summary.title }));
  return fakeAssistant.suggest({
    title: note.title,
    body: note.body,
    tags: [...note.tags],
    notes,
  });
}
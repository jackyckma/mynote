export const NOTE_TYPES = [
  { id: "note", label: "便條", fields: [] as const },
  {
    id: "article",
    label: "文章",
    fields: ["url", "source", "author", "published_on", "saved_on", "read_status"] as const,
  },
  {
    id: "knowledge",
    label: "知識",
    fields: ["topic", "source_url", "confidence"] as const,
  },
  {
    id: "task",
    label: "待辦",
    fields: ["due_on", "status", "priority"] as const,
  },
] as const;

export type NoteKind = (typeof NOTE_TYPES)[number]["id"];

export function isKind(value: string): value is NoteKind {
  return NOTE_TYPES.some((type) => type.id === value);
}
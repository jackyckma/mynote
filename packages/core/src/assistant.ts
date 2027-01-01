export interface AssistantNoteRef {
  id: string;
  title: string;
}

export interface AssistantInput {
  title: string;
  body: string;
  tags: string[];
  notes: AssistantNoteRef[];
}

export interface AssistantSuggestion {
  format: string | null;
  tags: string[];
  links: string[];
  title: string | null;
  clean: string | null;
}

export interface AssistantProvider {
  suggest(input: AssistantInput): Promise<AssistantSuggestion>;
}

function formatMarkdown(body: string): { formatted: string; changed: boolean } {
  const lines = body.split("\n");
  const trimmedLines = lines.map((line) => line.replace(/\s+$/, ""));
  let formatted = trimmedLines.join("\n");
  if (!formatted.endsWith("\n")) formatted += "\n";
  return { formatted, changed: formatted !== body };
}

function isJunkLine(line: string): boolean {
  const text = line.trim();
  if (text === "Advertisement" || text === "Skip to content") return true;
  return text.includes("Home") && text.includes("Subscribe");
}

function cleanWebClutter(body: string): { cleaned: string; changed: boolean } {
  const lines = body.split("\n");
  const kept = lines.filter((line) => !isJunkLine(line));
  if (kept.length === lines.length) return { cleaned: body, changed: false };
  let cleaned = kept.join("\n");
  if (body.endsWith("\n") && !cleaned.endsWith("\n")) cleaned += "\n";
  return { cleaned, changed: true };
}

function suggestTags(body: string, tags: string[]): string[] {
  if (body.includes("會議") && !tags.includes("會議")) return ["會議"];
  return [];
}

function hasWikilinkForTitle(body: string, title: string): boolean {
  const pattern = new RegExp(`\\[\\[${escapeRegExp(title)}(?:#|\\]|\\|)`);
  return pattern.test(body);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function suggestLinks(body: string, notes: AssistantNoteRef[]): string[] {
  const candidates: string[] = [];
  for (const note of notes) {
    const title = note.title.trim();
    if (!title || !body.includes(title)) continue;
    if (hasWikilinkForTitle(body, title)) continue;
    candidates.push(title);
  }
  return [...new Set(candidates)].sort((a, b) => a.localeCompare(b, "zh-Hant")).slice(0, 3);
}

function suggestTitle(title: string, body: string): string | null {
  const trimmed = title.trim();
  if (trimmed && trimmed !== "未命名") return null;
  const match = /^#\s+(.+)$/m.exec(body);
  const heading = match?.[1]?.trim();
  return heading || null;
}

export const fakeAssistant: AssistantProvider = {
  async suggest(input: AssistantInput): Promise<AssistantSuggestion> {
    const { formatted, changed: formatChanged } = formatMarkdown(input.body);
    const { cleaned, changed: cleanChanged } = cleanWebClutter(input.body);
    return {
      format: formatChanged ? formatted : null,
      tags: suggestTags(input.body, input.tags),
      links: suggestLinks(input.body, input.notes),
      title: suggestTitle(input.title, input.body),
      clean: cleanChanged ? cleaned : null,
    };
  },
};

export type SuggestionPart = keyof AssistantSuggestion;

export interface MutableAssistantNote {
  title: string;
  body: string;
  tags: string[];
}

export function applySuggestion(
  note: MutableAssistantNote,
  suggestion: AssistantSuggestion,
  part: SuggestionPart,
): MutableAssistantNote {
  switch (part) {
    case "format": {
      if (suggestion.format === null) return note;
      return { ...note, body: suggestion.format };
    }
    case "clean": {
      if (suggestion.clean === null) return note;
      return { ...note, body: suggestion.clean };
    }
    case "tags": {
      if (suggestion.tags.length === 0) return note;
      const merged = [...note.tags];
      for (const tag of suggestion.tags) {
        if (!merged.includes(tag)) merged.push(tag);
      }
      return { ...note, tags: merged };
    }
    case "title": {
      if (suggestion.title === null) return note;
      return { ...note, title: suggestion.title };
    }
    case "links": {
      if (suggestion.links.length === 0) return note;
      let body = note.body;
      for (const title of suggestion.links) {
        if (hasWikilinkForTitle(body, title)) continue;
        const suffix = body.endsWith("\n") || body.length === 0 ? "" : "\n";
        body = `${body}${suffix}[[${title}]]\n`;
      }
      return { ...note, body };
    }
    default:
      return note;
  }
}
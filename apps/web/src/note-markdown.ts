import { escapeHtml, splitWikilinks, wikilinkPreviewMarkup } from "@mynote/core";
import { Marked } from "marked";

const WIKILINK_TOKEN = "wikilink";

export function renderNoteMarkdown(
  source: string,
  resolveWikilinkId?: (title: string) => string | null,
): string {
  const marked = new Marked({ gfm: true, breaks: true });
  marked.use({
    extensions: [
      {
        name: WIKILINK_TOKEN,
        level: "inline",
        start(src: string) {
          const index = src.indexOf("[[");
          return index < 0 ? undefined : index;
        },
        tokenizer(src: string) {
          const match = /^\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/.exec(src);
          if (!match) return undefined;
          const title = match[1].trim();
          if (!title) return undefined;
          const alias = match[2]?.trim();
          return { type: WIKILINK_TOKEN, raw: match[0], title, text: alias || title };
        },
        renderer(token) {
          const title = String(token.title ?? "");
          const label = String(token.text ?? title);
          const resolve = typeof resolveWikilinkId === "function";
          const targetId = resolve ? resolveWikilinkId(title) : null;
          return wikilinkPreviewMarkup(title, label, targetId, resolve);
        },
      },
    ],
  });
  return marked.parse(source, { async: false }) as string;
}

/** Task lines stay plain text except `[[wikilinks]]`, matching the previous task renderer. */
export function renderTaskWikilinkHtml(
  text: string,
  resolveWikilinkId?: (title: string) => string | null,
): string {
  const resolve = typeof resolveWikilinkId === "function";
  return splitWikilinks(text)
    .map((segment) => {
      if (segment.kind === "text") return escapeHtml(segment.text);
      const targetId = resolve ? resolveWikilinkId(segment.title) : null;
      return wikilinkPreviewMarkup(segment.title, segment.label, targetId, resolve);
    })
    .join("");
}

export { escapeHtml };

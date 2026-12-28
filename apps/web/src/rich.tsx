import { segmentNote, splitWikilinks, type NoteBlock, type WikilinkSegment } from "@mynote/core";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useMemo, useRef } from "react";

marked.setOptions({ gfm: true, breaks: true });

function renderMarkdownHtml(source: string): string {
  const parsed = marked.parse(source, { async: false }) as string;
  return DOMPurify.sanitize(parsed);
}

function renderMarkdownInlineHtml(source: string): string {
  const parsed = marked.parseInline(source, { async: false }) as string;
  return DOMPurify.sanitize(parsed);
}

function WikilinkSegments({
  segments,
  onWikilink,
  resolveWikilinkId,
}: {
  segments: WikilinkSegment[];
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  return (
  <>
    {segments.map((segment, index) => {
      if (segment.kind === "text") {
        if (!segment.text) return null;
        const chunk = renderMarkdownInlineHtml(segment.text);
        return <span key={index} dangerouslySetInnerHTML={{ __html: chunk }} />;
      }
      if (!resolveWikilinkId) {
        return <span key={index}>[[{segment.label}]]</span>;
      }
      const targetId = resolveWikilinkId(segment.title);
      if (!targetId) {
        return (
          <span key={index} className="wikilink-missing">
            [[{segment.label}]] <small>沒有這張紙</small>
          </span>
        );
      }
      return (
        <button
          key={index}
          type="button"
          className="wikilink"
          data-wikilink={segment.title}
          onClick={() => onWikilink?.(segment.title)}
        >
          {segment.label}
        </button>
      );
    })}
  </>
  );
}

function Markdown({
  source,
  onWikilink,
  resolveWikilinkId,
}: {
  source: string;
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  const segments = useMemo(() => splitWikilinks(source), [source]);
  const hasWikilink = segments.some((segment) => segment.kind === "wikilink");
  const html = useMemo(() => (hasWikilink ? "" : renderMarkdownHtml(source)), [hasWikilink, source]);
  if (!source.trim()) return null;
  if (!hasWikilink) return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
  const paragraphs = source.split(/\n{2,}/);
  return (
    <div className="md">
      {paragraphs.map((paragraph, paragraphIndex) => {
        const paraSegments = splitWikilinks(paragraph);
        const inlineBreaks = paragraph.split("\n");
        if (inlineBreaks.length > 1) {
          return (
            <p key={paragraphIndex}>
              {inlineBreaks.map((line, lineIndex) => (
                <span key={lineIndex}>
                  {lineIndex > 0 ? <br /> : null}
                  <WikilinkSegments
                    segments={splitWikilinks(line)}
                    onWikilink={onWikilink}
                    resolveWikilinkId={resolveWikilinkId}
                  />
                </span>
              ))}
            </p>
          );
        }
        return (
          <p key={paragraphIndex}>
            <WikilinkSegments
              segments={paraSegments}
              onWikilink={onWikilink}
              resolveWikilinkId={resolveWikilinkId}
            />
          </p>
        );
      })}
    </div>
  );
}

function Mermaid({ chart }: { chart: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    const host = ref.current;
    if (!host) return undefined;
    host.textContent = "正在舖開這張圖…";
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          fontFamily: "Literata, Palatino, Songti TC, serif",
          themeVariables: {
            background: "#fbf6ee",
            primaryColor: "#f4d7d4",
            primaryTextColor: "#2c2118",
            primaryBorderColor: "#8d3b45",
            lineColor: "#8d3b45",
            secondaryColor: "#e4efe4",
            tertiaryColor: "#f8f1d8",
            fontFamily: "Literata, Palatino, serif",
          },
        });
        const id = `mmd-${crypto.randomUUID().slice(0, 8)}`;
        const rendered = await mermaid.render(id, chart);
        if (!cancelled) host.innerHTML = rendered.svg;
      } catch {
        if (!cancelled) host.textContent = "這張圖畫不出來。請檢查 Mermaid 語法。";
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chart]);
  return <div className="mermaid-sheet" ref={ref} />;
}

export function NoteBody({
  body,
  onToggleTask,
  onWikilink,
  resolveWikilinkId,
}: {
  body: string;
  onToggleTask?: (line: number, done: boolean) => void;
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  const blocks = useMemo(() => segmentNote(body), [body]);
  return (
    <div className="note-body">
      {blocks.map((block, index) => (
        <BlockView
          key={`${block.type}-${index}`}
          block={block}
          onToggleTask={onToggleTask}
          onWikilink={onWikilink}
          resolveWikilinkId={resolveWikilinkId}
        />
      ))}
    </div>
  );
}

function BlockView({
  block,
  onToggleTask,
  onWikilink,
  resolveWikilinkId,
}: {
  block: NoteBlock;
  onToggleTask?: (line: number, done: boolean) => void;
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  if (block.type === "mermaid") return <Mermaid chart={block.text} />;
  if (block.type === "task") {
    return (
      <label className="task-row">
        <input
          type="checkbox"
          checked={block.done}
          onChange={(event) => onToggleTask?.(block.line, event.target.checked)}
        />
        <span className={block.done ? "is-done" : ""}>{block.text || "未寫的事項"}</span>
      </label>
    );
  }
  return <Markdown source={block.text} onWikilink={onWikilink} resolveWikilinkId={resolveWikilinkId} />;
}
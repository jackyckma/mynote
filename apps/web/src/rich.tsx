import { segmentNote, type NoteBlock } from "@mynote/core";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { renderNoteMarkdown, renderTaskWikilinkHtml } from "./note-markdown";

marked.setOptions({ gfm: true, breaks: true });

function Markdown({
  source,
  onWikilink,
  resolveWikilinkId,
}: {
  source: string;
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  const html = useMemo(() => {
    const parsed = resolveWikilinkId || onWikilink
      ? renderNoteMarkdown(source, resolveWikilinkId)
      : (marked.parse(source, { async: false }) as string);
    return DOMPurify.sanitize(parsed);
  }, [source, onWikilink, resolveWikilinkId]);
  if (!source.trim()) return null;
  return <div className="md" onClick={(event) => openWikilinkFromEvent(event, onWikilink)} dangerouslySetInnerHTML={{ __html: html }} />;
}

function openWikilinkFromEvent(event: MouseEvent<HTMLElement>, onWikilink?: (title: string) => void): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest("[data-wikilink]");
  const title = button?.getAttribute("data-wikilink");
  if (!title) return;
  event.preventDefault();
  event.stopPropagation();
  onWikilink?.(title);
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
      <TaskRow
        block={block}
        onToggleTask={onToggleTask}
        onWikilink={onWikilink}
        resolveWikilinkId={resolveWikilinkId}
      />
    );
  }
  return <Markdown source={block.text} onWikilink={onWikilink} resolveWikilinkId={resolveWikilinkId} />;
}

function TaskRow({
  block,
  onToggleTask,
  onWikilink,
  resolveWikilinkId,
}: {
  block: Extract<NoteBlock, { type: "task" }>;
  onToggleTask?: (line: number, done: boolean) => void;
  onWikilink?: (title: string) => void;
  resolveWikilinkId?: (title: string) => string | null;
}) {
  const html = useMemo(() => {
    if (!block.text) return "";
    if (!resolveWikilinkId && !onWikilink) return "";
    return DOMPurify.sanitize(renderTaskWikilinkHtml(block.text, resolveWikilinkId));
  }, [block.text, onWikilink, resolveWikilinkId]);
  return (
    <label className="task-row">
      <input
        type="checkbox"
        checked={block.done}
        onChange={(event) => onToggleTask?.(block.line, event.target.checked)}
      />
      {html ? (
        <span
          className={block.done ? "is-done" : ""}
          onClick={(event) => openWikilinkFromEvent(event, onWikilink)}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <span className={block.done ? "is-done" : ""}>{block.text || "未寫的事項"}</span>
      )}
    </label>
  );
}

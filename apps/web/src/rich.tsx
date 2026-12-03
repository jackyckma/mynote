import { segmentNote, type NoteBlock } from "@mynote/core";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useMemo, useRef } from "react";

marked.setOptions({ gfm: true, breaks: true });

function Markdown({ source }: { source: string }) {
  const html = useMemo(() => {
    const parsed = marked.parse(source, { async: false }) as string;
    return DOMPurify.sanitize(parsed);
  }, [source]);
  if (!source.trim()) return null;
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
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
}: {
  body: string;
  onToggleTask?: (line: number, done: boolean) => void;
}) {
  const blocks = useMemo(() => segmentNote(body), [body]);
  return (
    <div className="note-body">
      {blocks.map((block, index) => (
        <BlockView key={`${block.type}-${index}`} block={block} onToggleTask={onToggleTask} />
      ))}
    </div>
  );
}

function BlockView({
  block,
  onToggleTask,
}: {
  block: NoteBlock;
  onToggleTask?: (line: number, done: boolean) => void;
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
  return <Markdown source={block.text} />;
}

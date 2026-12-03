import { COLUMNS, PAPERS, exportFilename, paperTilt, serializeNoteFile, setTaskDone, type ColumnKey, type PaperKey } from "@mynote/core";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api, downloadExport, downloadNoteFile, openSticky, type NoteDetail, type NoteSummary } from "./api";
import { NoteBody } from "./rich";

type View = "write" | "kanban" | "desk";
type EditorMode = "source" | "preview" | "split";

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash || "#/desk");
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || "#/desk");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

function routeOf(hash: string): { view: View | "sticky"; id?: string } {
  const sticky = /^#\/sticky\/([^/?#]+)/.exec(hash);
  if (sticky) return { view: "sticky", id: decodeURIComponent(sticky[1]) };
  const write = /^#\/write\/([^/?#]+)/.exec(hash);
  if (write) return { view: "write", id: decodeURIComponent(write[1]) };
  if (hash.startsWith("#/kanban")) return { view: "kanban" };
  if (hash.startsWith("#/write")) return { view: "write" };
  return { view: "desk" };
}

function go(hash: string): void {
  window.location.hash = hash;
}

export function App() {
  const hash = useHash();
  const route = routeOf(hash);
  if (route.view === "sticky") {
    if (!route.id) return <p className="sticky-sheet">找不到這張便條。</p>;
    return <StickyNote id={route.id} />;
  }
  return <DeskShell view={route.view} selectedId={route.id} />;
}

function DeskShell({ view, selectedId }: { view: View; selectedId?: string }) {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mode, setMode] = useState<EditorMode>(() => (localStorage.getItem("mynote-mode") as EditorMode) || "split");
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      api.notes({ q: query, tag, archived }).then(setNotes).catch((reason: Error) => setError(reason.message));
    }, 180);
    return () => window.clearTimeout(handle);
  }, [query, tag, archived, tick]);

  useEffect(() => {
    localStorage.setItem("mynote-mode", mode);
  }, [mode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (!meta) return;
      const key = event.key.toLowerCase();
      if (key === "n") {
        event.preventDefault();
        void createNote();
      } else if (event.shiftKey && key === "m") {
        event.preventDefault();
        setMode((current) => (current === "source" ? "preview" : current === "preview" ? "split" : "source"));
      } else if (event.key === "1") go(selectedId ? `#/write/${selectedId}` : "#/write");
      else if (event.key === "2") go("#/kanban");
      else if (event.key === "3") go("#/desk");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  async function createNote(): Promise<void> {
    const papers: PaperKey[] = ["cream", "blush", "sage", "mist", "butter"];
    const created = await api.create({ title: "未命名", body: "", paper: papers[notes.length % papers.length] });
    refresh();
    go(`#/write/${created.id}`);
  }

  const tags = useMemo(() => [...new Set(notes.flatMap((note) => note.tags))].sort(), [notes]);
  const active = notes.find((note) => note.id === selectedId) ?? notes[0];
  const writeId = selectedId ?? notes[0]?.id;

  return (
    <div className="app">
      <header className="topbar">
        <div className="wordmark">
          MyNote
          <small>自己的抽屜</small>
        </div>
        <nav className="view-switch">
          <button className={view === "write" ? "is-on" : ""} onClick={() => go(writeId ? `#/write/${writeId}` : "#/write")}>書寫</button>
          <button className={view === "kanban" ? "is-on" : ""} onClick={() => go("#/kanban")}>看板</button>
          <button className={view === "desk" ? "is-on" : ""} onClick={() => go("#/desk")}>桌面</button>
        </nav>
        <div className="top-actions">
          <button onClick={() => void createNote()}>新的一張</button>
          <button onClick={() => void downloadExport().catch((reason: Error) => setError(reason.message))}>匯出</button>
          <button onClick={() => setSettingsOpen(true)}>代理</button>
        </div>
      </header>
      {error ? <p className="banner" role="alert">{error}<button onClick={() => setError("")}>知道了</button></p> : null}
      <div className="stage">
        <aside className="sidebar">
          <label className="search">
            <span>找一張紙</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="標題或內文" />
          </label>
          <div className="tag-row">
            <button className={tag === "" ? "is-on" : ""} onClick={() => setTag("")}>全部</button>
            {tags.map((name) => (
              <button key={name} className={tag === name ? "is-on" : ""} onClick={() => setTag(name)}>{name}</button>
            ))}
          </div>
          <label className="archive-toggle">
            <input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />
            連封存一起看
          </label>
          <ul className="note-list">
            {notes.map((note) => (
              <li key={note.id}>
                <button className={note.id === active?.id ? "is-on" : ""} onClick={() => go(`#/write/${note.id}`)} data-paper={note.paper}>
                  <strong>{note.pinned ? "📌 " : ""}{note.title}</strong>
                  <em>{COLUMNS.find((column) => column.key === note.columnKey)?.label}</em>
                  <span>{note.excerpt || "這張還是空白的。"}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <main className="main-pane">
          {view === "kanban" ? <Kanban tick={tick} onMoved={refresh} onOpen={(id) => go(`#/write/${id}`)} /> : null}
          {view === "desk" ? <Desk notes={notes} onOpen={(id) => go(`#/write/${id}`)} onMoved={refresh} /> : null}
          {view === "write" && writeId ? (
            <WritePane
              id={writeId}
              others={notes}
              mode={mode}
              onMode={setMode}
              onChange={refresh}
              onDeleted={() => { refresh(); go("#/desk"); }}
              onError={setError}
            />
          ) : null}
          {view === "write" && !writeId ? <Empty onCreate={() => void createNote()} /> : null}
        </main>
      </div>
      {settingsOpen ? <Settings onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  );
}

function Empty({ onCreate }: { onCreate: () => void }) {
  return (
    <section className="empty-sheet">
      <p>抽屜是空的。</p>
      <button onClick={onCreate}>鋪上第一張紙</button>
    </section>
  );
}

function WritePane({
  id,
  others,
  mode,
  onMode,
  onChange,
  onDeleted,
  onError,
}: {
  id: string;
  others: NoteSummary[];
  mode: EditorMode;
  onMode: (mode: EditorMode) => void;
  onChange: () => void;
  onDeleted: () => void;
  onError: (message: string) => void;
}) {
  const [note, setNote] = useState<NoteDetail | null>(null);
  const [status, setStatus] = useState("讀取紙張…");
  const [tagDraft, setTagDraft] = useState("");
  const [linkTarget, setLinkTarget] = useState("");
  const noteRef = useRef<NoteDetail | null>(null);
  const revision = useRef("");
  const dirty = useRef(false);
  const saving = useRef(false);
  const timer = useRef(0);

  useEffect(() => {
    let dead = false;
    api.note(id).then((loaded) => {
      if (dead) return;
      noteRef.current = loaded;
      revision.current = loaded.updatedAt;
      setNote(loaded);
      setStatus("已攤開");
    }).catch((reason: Error) => onError(reason.message));
    return () => {
      dead = true;
    };
  }, [id, onError]);

  const flush = useCallback(async () => {
    const current = noteRef.current;
    if (!current) return;
    if (saving.current) {
      dirty.current = true;
      return;
    }
    saving.current = true;
    dirty.current = false;
    setStatus("正在收進抽屜…");
    try {
      const saved = await api.patch(current.id, {
        title: current.title,
        body: current.body,
        columnKey: current.columnKey,
        paper: current.paper,
        pinned: current.pinned,
        archived: current.archived,
        posX: current.posX,
        posY: current.posY,
        expectedUpdatedAt: revision.current,
      });
      revision.current = saved.updatedAt;
      if (!dirty.current) {
        noteRef.current = { ...saved, body: saved.body, title: saved.title };
        setNote(saved);
      }
      setStatus("已收好");
      onChange();
    } catch (error) {
      const code = (error as { status?: number }).status;
      if (code === 409) {
        const fresh = await api.note(current.id);
        noteRef.current = fresh;
        revision.current = fresh.updatedAt;
        dirty.current = false;
        setNote(fresh);
      }
      setStatus(error instanceof Error ? error.message : "儲存失敗");
    } finally {
      saving.current = false;
      if (dirty.current) void flush();
    }
  }, [onChange]);

  function edit(partial: Partial<NoteDetail>): void {
    setNote((current) => {
      if (!current) return current;
      const next = { ...current, ...partial };
      noteRef.current = next;
      return next;
    });
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 450);
  }

  if (!note) return <p className="loading">正在把紙攤開…</p>;

  const showSource = mode !== "preview";
  const showPreview = mode !== "source";

  return (
    <section className="write-layout">
      <div className="sheet" data-paper={note.paper}>
        <div className="sheet-toolbar">
          <input className="title-input" value={note.title} aria-label="標題" onChange={(event) => edit({ title: event.target.value })} />
          <div className="mode-switch" role="group" aria-label="Markdown 模式">
            {(["source", "split", "preview"] as const).map((item) => (
              <button key={item} className={mode === item ? "is-on" : ""} onClick={() => onMode(item)}>
                {item === "source" ? "來源" : item === "split" ? "並排" : "預覽"}
              </button>
            ))}
          </div>
          <span className="save-state">{status}</span>
        </div>
        <div className={`editor-grid is-${mode}`}>
          {showSource ? (
            <textarea
              className="source"
              aria-label="Markdown 來源"
              value={note.body}
              onChange={(event) => edit({ body: event.target.value })}
              spellCheck={false}
            />
          ) : null}
          {showPreview ? (
            <div className="preview">
              <NoteBody body={note.body} onToggleTask={(line, done) => edit({ body: setTaskDone(note.body, line, done) })} />
            </div>
          ) : null}
        </div>
      </div>
      <aside className="meta">
        <label>
          看板欄
          <select value={note.columnKey} onChange={(event) => edit({ columnKey: event.target.value as ColumnKey })}>
            {COLUMNS.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
          </select>
        </label>
        <div className="swatches" role="group" aria-label="紙色">
          {PAPERS.map((paper) => (
            <button key={paper.key} data-paper={paper.key} className={note.paper === paper.key ? "is-on" : ""} title={paper.label} onClick={() => edit({ paper: paper.key })} />
          ))}
        </div>
        <label className="archive-toggle">
          <input type="checkbox" checked={note.pinned} onChange={(event) => edit({ pinned: event.target.checked })} />
          釘在抽屜最上面
        </label>
        <form onSubmit={(event) => {
          event.preventDefault();
          const name = tagDraft.trim();
          if (!name) return;
          void api.addTag(note.id, name).then((saved) => {
            noteRef.current = saved;
            revision.current = saved.updatedAt;
            setNote(saved);
            setTagDraft("");
            onChange();
          }).catch((reason: Error) => onError(reason.message));
        }}>
          <span>標籤</span>
          <div className="chips">
            {note.tags.map((name) => (
              <button type="button" key={name} onClick={() => void api.removeTag(note.id, name).then((saved) => {
                noteRef.current = saved;
                revision.current = saved.updatedAt;
                setNote(saved);
                onChange();
              })}>{name} ×</button>
            ))}
          </div>
          <input value={tagDraft} onChange={(event) => setTagDraft(event.target.value)} placeholder="加上標籤" />
        </form>
        <div>
          <span>連結</span>
          <ul className="link-list">
            {note.links.map((link) => (
              <li key={link.id}>
                <button type="button" onClick={() => go(`#/write/${link.toId}`)}>{link.otherTitle}</button>
                <em>{link.kind === "wikilink" ? "文中" : link.kind === "references" ? "引用" : "相關"}</em>
                {link.kind !== "wikilink" ? <button type="button" onClick={() => void api.removeLink(link.id).then(() => api.note(note.id)).then((saved) => setNote(saved))}>移除</button> : null}
              </li>
            ))}
            {note.backlinks.map((link) => (
              <li key={`back-${link.id}`}>
                <button type="button" onClick={() => go(`#/write/${link.fromId}`)}>← {link.otherTitle}</button>
              </li>
            ))}
          </ul>
          <div className="link-add">
            <select value={linkTarget} onChange={(event) => setLinkTarget(event.target.value)} aria-label="連到另一則">
              <option value="">連到…</option>
              {others.filter((item) => item.id !== note.id).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
            <button type="button" onClick={() => {
              if (!linkTarget) return;
              void api.addLink(note.id, linkTarget, "related").then((saved) => {
                noteRef.current = saved;
                revision.current = saved.updatedAt;
                setNote(saved);
              });
            }}>連上</button>
          </div>
        </div>
        <div className="meta-actions">
          <button type="button" onClick={() => void openSticky(note.id, note.title)}>彈出便條</button>
          <button type="button" onClick={() => downloadNoteFile(exportFilename(note.title, note.id), serializeNoteFile({
            id: note.id,
            title: note.title,
            body: note.body,
            columnKey: note.columnKey,
            paper: note.paper,
            tags: note.tags,
            pinned: note.pinned,
            links: note.links.flatMap((link) => link.kind === "wikilink" ? [] : [{ to: link.toId, kind: link.kind }]),
          }))}>匯出此則</button>
          <button type="button" onClick={() => edit({ archived: !note.archived })}>{note.archived ? "取消封存" : "封存"}</button>
          <button type="button" className="danger" onClick={() => {
            if (window.confirm("把這張紙撕掉？")) void api.remove(note.id).then(onDeleted);
          }}>撕掉</button>
        </div>
      </aside>
    </section>
  );
}

function Kanban({ tick, onMoved, onOpen }: { tick: number; onMoved: () => void; onOpen: (id: string) => void }) {
  const [board, setBoard] = useState<Record<ColumnKey, NoteSummary[]> | null>(null);
  useEffect(() => {
    api.board().then(setBoard).catch(() => setBoard(null));
  }, [tick]);
  if (!board) return <p className="loading">正在排看板…</p>;
  return (
    <div className="kanban">
      {COLUMNS.map((column) => (
        <section
          key={column.key}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            const id = event.dataTransfer.getData("text/plain");
            if (!id) return;
            void api.note(id).then((note) => api.patch(id, { columnKey: column.key, expectedUpdatedAt: note.updatedAt })).then(onMoved);
          }}
        >
          <header>{column.label}<span>{board[column.key].length}</span></header>
          {board[column.key].map((note) => (
            <article key={note.id} data-paper={note.paper} draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", note.id)}>
              <button onClick={() => onOpen(note.id)}>{note.title}</button>
              <p>{note.excerpt}</p>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

function Desk({ notes, onOpen, onMoved }: { notes: NoteSummary[]; onOpen: (id: string) => void; onMoved: () => void }) {
  const height = Math.max(720, ...notes.map((note, index) => (note.posY ?? grid(index).y) + 260));
  return (
    <div className="desk" style={{ height }}>
      {notes.map((note, index) => {
        const spot = { x: note.posX ?? grid(index).x, y: note.posY ?? grid(index).y };
        return (
          <article
            key={note.id}
            className="desk-card"
            data-paper={note.paper}
            style={{ left: spot.x, top: spot.y, transform: `rotate(${paperTilt(note.id)}deg)` }}
            onPointerDown={(event) => startDrag(event, note, spot, onMoved)}
          >
            <header>{note.title}</header>
            <p>{note.excerpt || "空白的紙。"}</p>
            <div className="desk-actions">
              <button onClick={() => onOpen(note.id)}>打開</button>
              <button onClick={() => void openSticky(note.id, note.title)}>釘在螢幕上</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function grid(index: number): { x: number; y: number } {
  return { x: 28 + (index % 3) * 300, y: 24 + Math.floor(index / 3) * 250 };
}

function startDrag(
  event: ReactPointerEvent<HTMLElement>,
  note: NoteSummary,
  spot: { x: number; y: number },
  onMoved: () => void,
): void {
  if ((event.target as HTMLElement).closest("button")) return;
  const card = event.currentTarget;
  const originX = event.clientX;
  const originY = event.clientY;
  card.setPointerCapture(event.pointerId);
  const move = (ev: PointerEvent) => {
    card.style.left = `${spot.x + ev.clientX - originX}px`;
    card.style.top = `${spot.y + ev.clientY - originY}px`;
  };
  const up = (ev: PointerEvent) => {
    card.removeEventListener("pointermove", move);
    card.removeEventListener("pointerup", up);
    const posX = Math.max(8, spot.x + ev.clientX - originX);
    const posY = Math.max(8, spot.y + ev.clientY - originY);
    void api.note(note.id).then((fresh) => api.patch(note.id, { posX, posY, expectedUpdatedAt: fresh.updatedAt })).then(onMoved);
  };
  card.addEventListener("pointermove", move);
  card.addEventListener("pointerup", up);
}

function StickyNote({ id }: { id: string }) {
  const [note, setNote] = useState<NoteDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const noteRef = useRef<NoteDetail | null>(null);
  const timer = useRef(0);
  useEffect(() => {
    document.body.classList.add("is-sticky");
    api.note(id).then((loaded) => {
      noteRef.current = loaded;
      setNote(loaded);
    }).catch((reason: Error) => setError(reason.message));
    return () => document.body.classList.remove("is-sticky");
  }, [id]);

  async function close(): Promise<void> {
    if ("__TAURI_INTERNALS__" in window) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
      return;
    }
    window.close();
  }

  function queueSave(partial: Partial<NoteDetail>): void {
    const current = noteRef.current;
    if (!current) return;
    const next = { ...current, ...partial };
    noteRef.current = next;
    setNote(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const latest = noteRef.current;
      if (!latest) return;
      void api.patch(latest.id, {
        title: latest.title,
        body: latest.body,
        expectedUpdatedAt: latest.updatedAt,
      }).then((saved) => {
        noteRef.current = saved;
        setNote(saved);
      }).catch((reason: Error) => setError(reason.message));
    }, 400);
  }

  if (error) return <p className="sticky-sheet">{error}</p>;
  if (!note) return <p className="sticky-sheet">正在取出這張便條…</p>;
  return (
    <article className="sticky-sheet" data-paper={note.paper}>
      <header data-tauri-drag-region>
        <strong data-tauri-drag-region>{note.title}</strong>
        <button onClick={() => void close()} aria-label="關閉便條">×</button>
      </header>
      {editing ? (
        <textarea value={note.body} aria-label="便條內文" onChange={(event) => queueSave({ body: event.target.value })} />
      ) : (
        <div onDoubleClick={() => setEditing(true)}>
          <NoteBody body={note.body} onToggleTask={(line, done) => queueSave({ body: setTaskDone(note.body, line, done) })} />
        </div>
      )}
      <footer>
        <button onClick={() => setEditing((value) => !value)}>{editing ? "看預覽" : "改來源"}</button>
      </footer>
    </article>
  );
}

function Settings({ onClose }: { onClose: () => void }) {
  const [command, setCommand] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    api.settings().then((settings) => setCommand(settings.agentCommand)).catch((reason: Error) => setNote(reason.message));
  }, []);
  return (
    <div className="modal-back" onClick={onClose}>
      <form className="modal" onClick={(event) => event.stopPropagation()} onSubmit={(event) => {
        event.preventDefault();
        void api.saveSettings(command).then(() => setNote("已記住這道指令。")).catch((reason: Error) => setNote(reason.message));
      }}>
        <h2>把紙交給代理</h2>
        <p>指令裡的 <code>{"{{file}}"}</code> 會換成暫存的 Markdown。代理改完檔案、結束代碼為 0，內容就寫回資料庫。也可以用環境變數 <code>MYNOTE_FILE</code>。</p>
        <textarea value={command} onChange={(event) => setCommand(event.target.value)} placeholder='例如 claude -p "修這則筆記" {{file}}' aria-label="代理指令" />
        <div className="modal-actions">
          <button type="submit">記住</button>
          <button type="button" onClick={onClose}>關閉</button>
        </div>
        {note ? <p>{note}</p> : null}
      </form>
    </div>
  );
}

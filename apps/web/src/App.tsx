import { COLUMNS, NOTE_TYPES, PAPERS, applySuggestion, expandSlashLine, exportFilename, filterCommands, noteIdForWikilinkTitle, paperTilt, previewDelay, rankNoteSearch, serializeNoteFile, setTaskDone, windowSlice, type AssistantSuggestion, type ColumnKey, type NoteKind, type PaperKey, type ReadStatus, type SuggestionPart } from "@mynote/core";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { api, downloadExport, downloadNoteFile, openSticky, type NoteDetail, type NotePatch, type NoteSummary, type OrbitaBrowseItem, type OrbitaBrowseMemory, type OrbitaBrowseMemoryItem, type OrbitaBrowseNote, type OrbitaBrowseProject, type OrbitaBrowseProjectItem, type OrbitaBrowseTicket, type OrbitaBrowseTicketItem } from "./api";
import { useDraftSaver } from "./draft";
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

function firstMarkdownH1(body: string): string | null {
  const match = /^#\s+(.+?)\s*$/m.exec(body);
  return match ? match[1].trim() : null;
}

function titleFromBodyIfUnnamed(title: string, body: string): string | undefined {
  const trimmed = title.trim();
  if (trimmed && trimmed !== "未命名") return undefined;
  return firstMarkdownH1(body) ?? undefined;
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

function OrbitaBrowsePanel({
  label,
  type,
  onError,
}: {
  label: string;
  type: "report" | "instruction";
  onError: (message: string) => void;
}) {
  const [items, setItems] = useState<OrbitaBrowseItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [open, setOpen] = useState<OrbitaBrowseNote | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback((mode: "reset" | "more", cursor?: string) => {
    setLoading(true);
    void api.orbitaBrowseNotes(type, mode === "more" ? cursor : undefined)
      .then((result) => {
        setItems((current) => (mode === "more" ? [...current, ...result.items] : result.items));
        setNextCursor(result.nextCursor);
      })
      .catch((reason: Error) => {
        setItems([]);
        setNextCursor(undefined);
        onError(reason.message);
      })
      .finally(() => setLoading(false));
  }, [type, onError]);

  useEffect(() => {
    setOpen(null);
    load("reset");
  }, [load]);

  return (
    <section className="orbita-browse">
      <h3 className="orbita-browse-title">{label}</h3>
      <ul className="orbita-browse-list">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`touch-target${open?.id === item.id ? " is-on" : ""}`}
              onClick={() => {
                void api.orbitaBrowseNote(item.id)
                  .then(setOpen)
                  .catch((reason: Error) => onError(reason.message));
              }}
            >
              {item.title?.trim() || "未命名"}
            </button>
          </li>
        ))}
      </ul>
      {nextCursor ? (
        <button type="button" className="touch-target" disabled={loading} onClick={() => load("more", nextCursor)}>
          載入更多
        </button>
      ) : null}
      {open ? (
        <article className="orbita-browse-read" aria-readonly="true">
          <h4>{open.title?.trim() || "未命名"}</h4>
          <NoteBody body={open.body} />
        </article>
      ) : null}
    </section>
  );
}

function OrbitaTicketsBrowsePanel({ onError }: { onError: (message: string) => void }) {
  const [items, setItems] = useState<OrbitaBrowseTicketItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [open, setOpen] = useState<OrbitaBrowseTicket | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback((mode: "reset" | "more", cursor?: string) => {
    setLoading(true);
    void api.orbitaBrowseTickets(mode === "more" ? cursor : undefined)
      .then((result) => {
        setItems((current) => (mode === "more" ? [...current, ...result.items] : result.items));
        setNextCursor(result.nextCursor);
      })
      .catch((reason: Error) => {
        setItems([]);
        setNextCursor(undefined);
        onError(reason.message);
      })
      .finally(() => setLoading(false));
  }, [onError]);

  useEffect(() => {
    setOpen(null);
    load("reset");
  }, [load]);

  return (
    <section className="orbita-browse">
      <h3 className="orbita-browse-title">票券</h3>
      <ul className="orbita-browse-list">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`touch-target${open?.id === item.id ? " is-on" : ""}`}
              onClick={() => {
                void api.orbitaBrowseTicket(item.id)
                  .then(setOpen)
                  .catch((reason: Error) => onError(reason.message));
              }}
            >
              {item.title?.trim() || "未命名"}
              {item.status ? `（${item.status}）` : ""}
            </button>
          </li>
        ))}
      </ul>
      {nextCursor ? (
        <button type="button" className="touch-target" disabled={loading} onClick={() => load("more", nextCursor)}>
          載入更多
        </button>
      ) : null}
      {open ? (
        <article className="orbita-browse-read" aria-readonly="true">
          <h4>
            {open.title?.trim() || "未命名"}
            {open.status ? `（${open.status}）` : ""}
          </h4>
          {open.body ? <NoteBody body={open.body} /> : <p>（無正文）</p>}
        </article>
      ) : null}
    </section>
  );
}

function OrbitaProjectsBrowsePanel({ onError }: { onError: (message: string) => void }) {
  const [items, setItems] = useState<OrbitaBrowseProjectItem[]>([]);
  const [open, setOpen] = useState<OrbitaBrowseProject | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    void api.orbitaBrowseProjects()
      .then((result) => setItems(result.items))
      .catch((reason: Error) => {
        setItems([]);
        onError(reason.message);
      })
      .finally(() => setLoading(false));
  }, [onError]);

  useEffect(() => {
    setOpen(null);
    load();
  }, [load]);

  return (
    <section className="orbita-browse">
      <h3 className="orbita-browse-title">專案</h3>
      {loading && items.length === 0 ? <p>載入中…</p> : null}
      <ul className="orbita-browse-list">
        {items.map((item) => (
          <li key={item.slug}>
            <button
              type="button"
              className={`touch-target${open?.slug === item.slug ? " is-on" : ""}`}
              onClick={() => {
                void api.orbitaBrowseProject(item.slug)
                  .then(setOpen)
                  .catch((reason: Error) => onError(reason.message));
              }}
            >
              {item.name?.trim() || item.slug}
              {item.status ? `（${item.status}）` : ""}
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <article className="orbita-browse-read" aria-readonly="true">
          <h4>
            {open.name?.trim() || open.slug}
            {open.status ? `（${open.status}）` : ""}
          </h4>
          {open.body ? <NoteBody body={open.body} /> : <p>（無正文）</p>}
        </article>
      ) : null}
    </section>
  );
}

function OrbitaMemoriesBrowsePanel({ onError }: { onError: (message: string) => void }) {
  const [items, setItems] = useState<OrbitaBrowseMemoryItem[]>([]);
  const [open, setOpen] = useState<OrbitaBrowseMemory | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    void api.orbitaBrowseMemories()
      .then((result) => setItems(result.items))
      .catch((reason: Error) => {
        setItems([]);
        onError(reason.message);
      })
      .finally(() => setLoading(false));
  }, [onError]);

  useEffect(() => {
    setOpen(null);
    load();
  }, [load]);

  return (
    <section className="orbita-browse">
      <h3 className="orbita-browse-title">記憶</h3>
      {loading && items.length === 0 ? <p>載入中…</p> : null}
      <ul className="orbita-browse-list">
        {items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              className={`touch-target${open?.key === item.key ? " is-on" : ""}`}
              onClick={() => {
                void api.orbitaBrowseMemory(item.key)
                  .then(setOpen)
                  .catch((reason: Error) => onError(reason.message));
              }}
            >
              {item.key}
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <article className="orbita-browse-read" aria-readonly="true">
          <h4>{open.key}</h4>
          {open.body ? <NoteBody body={open.body} /> : <p>（無正文）</p>}
        </article>
      ) : null}
    </section>
  );
}

function DeskShell({ view, selectedId }: { view: View; selectedId?: string }) {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [kindFilter, setKindFilter] = useState<NoteKind | "">("");
  const [orbitaTypeFilter, setOrbitaTypeFilter] = useState("");
  const [orbitaNextCursor, setOrbitaNextCursor] = useState<string | undefined>();
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [mode, setMode] = useState<EditorMode>(() => (localStorage.getItem("mynote-mode") as EditorMode) || "split");
  const [tick, setTick] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [noteWindowStart, setNoteWindowStart] = useState(0);
  const NOTE_WINDOW_SIZE = 40;
  const [activeVault, setActiveVault] = useState<"local" | "orbita">("local");
  const [vaultListState, setVaultListState] = useState<"ready" | "error">("ready");
  const [bodyFocusNoteId, setBodyFocusNoteId] = useState<string | null>(null);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    api.vaults().then((response) => setActiveVault(response.active)).catch(() => setActiveVault("local"));
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      api.notes({
        q: query,
        tag,
        archived,
        kind: kindFilter || undefined,
        type: activeVault === "orbita" && orbitaTypeFilter ? orbitaTypeFilter : undefined,
      }).then((result) => {
        setNotes(result.notes);
        setOrbitaNextCursor(result.nextCursor);
        setVaultListState("ready");
      }).catch((reason: Error) => {
        setNotes([]);
        setOrbitaNextCursor(undefined);
        setVaultListState("error");
        setError(reason.message);
      });
    }, 180);
    return () => window.clearTimeout(handle);
  }, [query, tag, kindFilter, orbitaTypeFilter, archived, tick, activeVault]);

  useEffect(() => {
    setNoteWindowStart(0);
  }, [query, tag, kindFilter, orbitaTypeFilter, archived, tick]);

  const sidebarNotes = useMemo(() => rankNoteSearch(notes, query), [notes, query]);
  const visibleNotes = useMemo(
    () => (activeVault === "orbita" ? sidebarNotes : windowSlice(sidebarNotes, noteWindowStart, NOTE_WINDOW_SIZE)),
    [activeVault, sidebarNotes, noteWindowStart],
  );
  const noteWindowEnd = Math.min(noteWindowStart + NOTE_WINDOW_SIZE, sidebarNotes.length);
  const canShiftNoteWindowBack = noteWindowStart > 0;
  const canShiftNoteWindowForward = noteWindowEnd < sidebarNotes.length;

  useEffect(() => {
    localStorage.setItem("mynote-mode", mode);
  }, [mode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        setPalette(false);
        return;
      }
      const meta = event.metaKey || event.ctrlKey;
      if (!meta) return;
      const key = event.key.toLowerCase();
      if (key === "k") {
        event.preventDefault();
        setPalette((open) => !open);
      } else if (key === "n") {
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

  async function pasteKnowledge(): Promise<void> {
    const papers: PaperKey[] = ["cream", "blush", "sage", "mist", "butter"];
    try {
      const created = await api.createLocal({
        title: "未命名",
        body: "",
        kind: "knowledge",
        paper: papers[notes.length % papers.length],
      });
      if (activeVault !== "local") {
        const result = await api.setActiveVault("local");
        setActiveVault(result.active);
        setOrbitaTypeFilter("");
        setOrbitaNextCursor(undefined);
        setNotes([]);
      }
      refresh();
      setMode("source");
      setBodyFocusNoteId(created.id);
      go(`#/write/${created.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法建立知識稿");
    }
  }

  const tags = useMemo(() => [...new Set(notes.flatMap((note) => note.tags))].sort(), [notes]);
  const active = notes.find((note) => note.id === selectedId) ?? notes[0];
  const writeId = selectedId ?? notes[0]?.id;

  const openNote = (id: string) => {
    setDrawerOpen(false);
    go(`#/write/${id}`);
  };

  return (
    <div className="app" data-drawer={drawerOpen ? "open" : "closed"} data-stage-lock>
      <header className="topbar">
        <button type="button" className="sidebar-toggle touch-target" data-sidebar-toggle aria-expanded={drawerOpen} aria-label="打開筆記列表" onClick={() => setDrawerOpen((open) => !open)}>
          列表
        </button>
        <div className="wordmark">
          MyNote
          <small>自己的抽屜</small>
        </div>
        <nav className="view-switch">
          <button className={`touch-target${view === "write" ? " is-on" : ""}`} onClick={() => go(writeId ? `#/write/${writeId}` : "#/write")}>書寫</button>
          <button className={`touch-target${view === "kanban" ? " is-on" : ""}`} onClick={() => go("#/kanban")}>看板</button>
          <button className={`touch-target${view === "desk" ? " is-on" : ""}`} onClick={() => go("#/desk")}>桌面</button>
        </nav>
        <div className="top-actions">
          <button className="touch-target" onClick={() => void createNote()}>新的一張</button>
          <button type="button" className="touch-target" data-paste-knowledge onClick={() => void pasteKnowledge()}>貼上成知識</button>
          <button className="touch-target" onClick={() => void downloadExport().catch((reason: Error) => setError(reason.message))}>匯出</button>
          <button className="touch-target" onClick={() => setSettingsOpen(true)}>代理</button>
        </div>
      </header>
      {error ? <p className="banner" role="alert">{error}<button onClick={() => setError("")}>知道了</button></p> : null}
      <div className="stage" onClick={() => drawerOpen && setDrawerOpen(false)}>
        <aside className="sidebar" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="drawer-close touch-target"
            data-drawer-close
            aria-label="關閉筆記列表"
            onClick={() => setDrawerOpen(false)}
          >
            關閉
          </button>
          <label className="search">
            <span>找一張紙</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="標題或內文" />
          </label>
          <label className="vault-switch">
            <span>存放處</span>
            <select
              data-vault-switcher
              className="touch-target"
              value={activeVault}
              onChange={(event) => {
                const id = event.target.value as "local" | "orbita";
                if (id === activeVault) return;
                void api.setActiveVault(id)
                  .then((result) => {
                    setActiveVault(result.active);
                    setOrbitaTypeFilter("");
                    setOrbitaNextCursor(undefined);
                    setNotes([]);
                    refresh();
                  })
                  .catch((reason: Error) => {
                    setNotes([]);
                    setVaultListState("error");
                    setError(reason.message);
                  });
              }}
            >
              <option value="local">本機</option>
              <option value="orbita">Orbita</option>
            </select>
          </label>
          <div className="tag-row" data-filter="kind">
            <button type="button" className={kindFilter === "" ? "is-on" : ""} onClick={() => setKindFilter("")}>全部</button>
            {NOTE_TYPES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={kindFilter === entry.id ? "is-on" : ""}
                onClick={() => setKindFilter(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>
          {activeVault === "orbita" ? (
            <div className="tag-row" data-filter="type" aria-label="Orbita 文件類型">
              <button type="button" className={orbitaTypeFilter === "" ? "is-on" : ""} onClick={() => setOrbitaTypeFilter("")}>全部類型</button>
              {(["report", "instruction", "decision"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  className={orbitaTypeFilter === name ? "is-on" : ""}
                  onClick={() => setOrbitaTypeFilter(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
          {activeVault === "orbita" ? (
            <>
              {/* Orbita 只讀瀏覽：報告、計畫、票券、專案、記憶（docs/ux-audit-2026-12.md） */}
              <section data-orbita-browse="reports">
                <OrbitaBrowsePanel label="報告" type="report" onError={setError} />
              </section>
              <section data-orbita-browse="plans">
                <OrbitaBrowsePanel label="計畫" type="instruction" onError={setError} />
              </section>
              <section data-orbita-browse="tickets">
                <OrbitaTicketsBrowsePanel onError={setError} />
              </section>
              <section data-orbita-browse="projects">
                <OrbitaProjectsBrowsePanel onError={setError} />
              </section>
              <section data-orbita-browse="memories">
                <OrbitaMemoriesBrowsePanel onError={setError} />
              </section>
            </>
          ) : null}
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
          <div className="note-window-controls" data-note-window>
            {activeVault === "orbita" ? (
              <>
                <span>{notes.length === 0 ? "0" : `已載入 ${notes.length} 筆`}</span>
                {orbitaNextCursor ? (
                  <button
                    type="button"
                    className="touch-target"
                    onClick={() => {
                      void api.notes({
                        q: query,
                        kind: kindFilter || undefined,
                        type: orbitaTypeFilter || undefined,
                        cursor: orbitaNextCursor,
                      }).then((result) => {
                        setNotes((current) => [...current, ...result.notes]);
                        setOrbitaNextCursor(result.nextCursor);
                      }).catch((reason: Error) => setError(reason.message));
                    }}
                  >
                    載入更多
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="touch-target"
                  disabled={!canShiftNoteWindowBack}
                  onClick={() => setNoteWindowStart((start) => Math.max(0, start - NOTE_WINDOW_SIZE))}
                >
                  較舊
                </button>
                <span>
                  {sidebarNotes.length === 0 ? "0" : `${noteWindowStart + 1}–${noteWindowEnd}`} / {sidebarNotes.length}
                </span>
                <button
                  type="button"
                  className="touch-target"
                  disabled={!canShiftNoteWindowForward}
                  onClick={() => setNoteWindowStart((start) => start + NOTE_WINDOW_SIZE)}
                >
                  較新
                </button>
              </>
            )}
          </div>
          <ul className="note-list" data-vault-list-state={vaultListState}>
            {visibleNotes.map((note) => (
              <li key={note.id}>
                <button className={`touch-target${note.id === active?.id ? " is-on" : ""}`} onClick={() => openNote(note.id)} data-paper={note.paper}>
                  <strong>{note.pinned ? "📌 " : ""}{note.title}</strong>
                  <em>{COLUMNS.find((column) => column.key === note.columnKey)?.label}</em>
                  <span>{(note.snippet || note.excerpt || "這張還是空白的。").replaceAll("«", "").replaceAll("»", "")}</span>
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
              showSendToOrbita={activeVault === "local"}
              focusBody={bodyFocusNoteId === writeId}
              onBodyFocusHandled={() => setBodyFocusNoteId(null)}
            />
          ) : null}
          {view === "write" && !writeId ? <Empty onCreate={() => void createNote()} /> : null}
        </main>
      </div>
      {settingsOpen ? <Settings onClose={() => setSettingsOpen(false)} /> : null}
      {palette ? (
        <CommandPalette
          commands={[
            { title: "新的一張", run: () => void createNote() },
            { title: "書寫", run: () => go(writeId ? `#/write/${writeId}` : "#/write") },
            { title: "看板", run: () => go("#/kanban") },
            { title: "桌面", run: () => go("#/desk") },
            { title: "匯出", run: () => void downloadExport().catch((reason: Error) => setError(reason.message)) },
          ]}
          onClose={() => setPalette(false)}
        />
      ) : null}
    </div>
  );
}

type MetadataField =
  | "url"
  | "source"
  | "author"
  | "published_on"
  | "saved_on"
  | "read_status"
  | "topic"
  | "source_url"
  | "confidence"
  | "due_on"
  | "status"
  | "priority";

function metadataFieldLabel(field: MetadataField): string {
  const labels: Record<MetadataField, string> = {
    url: "連結",
    source: "來源",
    author: "作者",
    published_on: "發佈日",
    saved_on: "收藏日",
    read_status: "閱讀狀態",
    topic: "主題",
    source_url: "來源網址",
    confidence: "信心",
    due_on: "到期日",
    status: "狀態",
    priority: "優先度",
  };
  return labels[field];
}

function metadataFieldValue(note: NoteDetail, field: MetadataField): string {
  switch (field) {
    case "url": return note.url ?? "";
    case "source": return note.source ?? "";
    case "author": return note.author ?? "";
    case "published_on": return note.publishedOn ?? "";
    case "saved_on": return note.savedOn ?? "";
    case "read_status": return note.readStatus;
    case "topic": return note.topic ?? "";
    case "source_url": return note.sourceUrl ?? "";
    case "confidence": return note.confidence ?? "";
    case "due_on": return note.dueOn ?? "";
    case "status": return note.status ?? "";
    case "priority": return note.priority ?? "";
  }
}

function metadataPatchForField(field: MetadataField, raw: string): NotePatch {
  const empty = raw.trim() === "" ? null : raw;
  switch (field) {
    case "url": return { url: empty };
    case "source": return { source: empty };
    case "author": return { author: empty };
    case "published_on": return { publishedOn: empty };
    case "saved_on": return { savedOn: empty };
    case "read_status": return { readStatus: raw as ReadStatus };
    case "topic": return { topic: empty };
    case "source_url": return { sourceUrl: empty };
    case "confidence": return { confidence: empty };
    case "due_on": return { dueOn: empty };
    case "status": return { status: empty };
    case "priority": return { priority: empty };
  }
}

function MetadataPanel({
  note,
  onPatch,
}: {
  note: NoteDetail;
  onPatch: (patch: NotePatch) => Promise<boolean>;
}) {
  const kind = note.kind ?? "note";
  const typeDef = NOTE_TYPES.find((entry) => entry.id === kind) ?? NOTE_TYPES[0];
  const fields = typeDef.fields as readonly MetadataField[];

  return (
    <details className="metadata-panel" data-metadata-panel>
      <summary>類型與欄位</summary>
      <div className="metadata-fields">
        <label>
          類型
          <select
            className="touch-target"
            value={kind}
            onChange={(event) => {
              const next = event.target.value as NoteKind;
              if (next === kind) return;
              void onPatch({ kind: next });
            }}
          >
            {NOTE_TYPES.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
        </label>
        {fields.map((field) => {
          const value = metadataFieldValue(note, field);
          const label = metadataFieldLabel(field);
          if (field === "read_status") {
            return (
              <label key={field}>
                {label}
                <select
                  className="touch-target"
                  name="read_status"
                  value={value}
                  onChange={(event) => void onPatch(metadataPatchForField(field, event.target.value))}
                >
                  <option value="unread">未讀</option>
                  <option value="reading">閱讀中</option>
                  <option value="done">已讀</option>
                </select>
              </label>
            );
          }
          const onBlur = (event: React.FocusEvent<HTMLInputElement>) => {
            const next = event.target.value;
            if (next === value) return;
            void onPatch(metadataPatchForField(field, next));
          };
          if (field === "published_on") {
            return (
              <label key={`${note.id}-${field}-${value}`}>
                {label}
                <input className="touch-target" name="published_on" type="date" defaultValue={value} onBlur={onBlur} />
              </label>
            );
          }
          if (field === "saved_on") {
            return (
              <label key={`${note.id}-${field}-${value}`}>
                {label}
                <input className="touch-target" name="saved_on" type="date" defaultValue={value} onBlur={onBlur} />
              </label>
            );
          }
          if (field === "due_on") {
            return (
              <label key={`${note.id}-${field}-${value}`}>
                {label}
                <input className="touch-target" name="due_on" type="date" defaultValue={value} onBlur={onBlur} />
              </label>
            );
          }
          if (field === "source_url") {
            return (
              <label key={`${note.id}-${field}-${value}`}>
                {label}
                <input className="touch-target" name="source_url" type="text" defaultValue={value} onBlur={onBlur} />
              </label>
            );
          }
          if (field === "confidence") {
            return (
              <label key={`${note.id}-${field}-${value}`}>
                {label}
                <input className="touch-target" name="confidence" type="text" defaultValue={value} onBlur={onBlur} />
              </label>
            );
          }
          return (
            <label key={`${note.id}-${field}-${value}`}>
              {label}
              <input className="touch-target" name={field} type="text" defaultValue={value} onBlur={onBlur} />
            </label>
          );
        })}
      </div>
    </details>
  );
}

function useEditorKeyboardInset(editorRef: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const root = editorRef.current;
    const setInset = (px: number) => {
      if (root) root.style.setProperty("--keyboard-inset", `${px}px`);
    };
    const viewport = window.visualViewport;
    if (!viewport || !root) {
      setInset(0);
      return;
    }
    const sync = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setInset(covered);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      setInset(0);
    };
  }, [editorRef]);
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
  showSendToOrbita,
  focusBody,
  onBodyFocusHandled,
}: {
  id: string;
  others: NoteSummary[];
  mode: EditorMode;
  onMode: (mode: EditorMode) => void;
  onChange: () => void;
  onDeleted: () => void;
  onError: (message: string) => void;
  showSendToOrbita: boolean;
  focusBody?: boolean;
  onBodyFocusHandled?: () => void;
}) {
  const [tagDraft, setTagDraft] = useState("");
  const [linkTarget, setLinkTarget] = useState("");
  const [orbitaSendStatus, setOrbitaSendStatus] = useState("");
  const [assistantSuggestion, setAssistantSuggestion] = useState<AssistantSuggestion | null>(null);
  const [assistantForNoteId, setAssistantForNoteId] = useState<string | null>(null);
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantError, setAssistantError] = useState("");
  const assistantRequestGen = useRef(0);
  const draft = useDraftSaver(id, onChange);
  const note = draft.note;
  const status = draft.status;
  const [vaultNotes, setVaultNotes] = useState<NoteSummary[]>([]);
  const [vaultReady, setVaultReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setVaultReady(false);
    void api
      .notes({ archived: true })
      .then((result) => {
        if (cancelled) return;
        setVaultNotes(result.notes);
        setVaultReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setVaultNotes([]);
        setVaultReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id, note?.updatedAt]);

  const resolveWikilinkId = useCallback(
    (title: string) => noteIdForWikilinkTitle(vaultNotes, title, note?.id),
    [vaultNotes, note?.id],
  );
  const openWikilink = useCallback(
    (title: string) => {
      const targetId = noteIdForWikilinkTitle(vaultNotes, title, note?.id);
      if (targetId) go(`#/write/${targetId}`);
    },
    [vaultNotes, note?.id],
  );

  async function changeMeta(work: () => Promise<NoteDetail>): Promise<boolean> {
    try {
      await draft.flush();
      draft.adopt(await work());
      onChange();
      return true;
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "沒有寫上");
      return false;
    }
  }

  async function patchMetadata(patch: NotePatch): Promise<boolean> {
    const current = draft.note;
    if (!current) return false;
    return changeMeta(() => api.patch(current.id, { ...patch, expectedUpdatedAt: current.updatedAt }));
  }

  function edit(partial: Partial<NoteDetail>): void {
    draft.edit(partial);
  }

  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  useEditorKeyboardInset(editorRef);
  const caret = useRef<number | null>(null);
  const [previewBody, setPreviewBody] = useState("");
  useEffect(() => {
    if (note) setPreviewBody(note.body);
  }, [id]);
  useEffect(() => {
    if (!note) return;
    const handle = window.setTimeout(() => setPreviewBody(note.body), previewDelay(note.body.length));
    return () => window.clearTimeout(handle);
  }, [note?.body]);
  useEffect(() => {
    const area = sourceRef.current;
    if (!area || caret.current === null) return;
    const place = caret.current;
    caret.current = null;
    area.selectionStart = place;
    area.selectionEnd = place;
  }, [note?.body]);

  useEffect(() => {
    assistantRequestGen.current += 1;
    setOrbitaSendStatus("");
    setAssistantSuggestion(null);
    setAssistantForNoteId(null);
    setAssistantError("");
    setAssistantBusy(false);
  }, [id]);

  async function requestAssistantSuggestions(): Promise<void> {
    if (!note) return;
    const forId = note.id;
    const gen = ++assistantRequestGen.current;
    setAssistantError("");
    setAssistantBusy(true);
    try {
      await draft.flush();
      const suggestion = await api.assistantSuggest(forId);
      if (assistantRequestGen.current !== gen || draft.note?.id !== forId) return;
      setAssistantForNoteId(forId);
      setAssistantSuggestion(suggestion);
    } catch (reason) {
      if (assistantRequestGen.current !== gen) return;
      setAssistantSuggestion(null);
      setAssistantForNoteId(null);
      setAssistantError(reason instanceof Error ? reason.message : "無法取得建議");
    } finally {
      if (assistantRequestGen.current === gen) setAssistantBusy(false);
    }
  }

  async function acceptAssistantPart(part: SuggestionPart): Promise<void> {
    const current = draft.note;
    if (!current || !assistantSuggestion || assistantForNoteId !== current.id) {
      if (assistantSuggestion && assistantForNoteId !== current?.id) dismissAssistantSuggestions();
      return;
    }
    const merged = applySuggestion(
      { title: current.title, body: current.body, tags: [...current.tags] },
      assistantSuggestion,
      part,
    );
    const patch: NotePatch = {};
    if (part === "title" && merged.title !== current.title) patch.title = merged.title;
    if (part === "tags") patch.tags = merged.tags;
    if ((part === "format" || part === "clean" || part === "links") && merged.body !== current.body) {
      patch.body = merged.body;
    }
    if (Object.keys(patch).length === 0) return;
    const saved = await changeMeta(() => api.patch(current.id, { ...patch, expectedUpdatedAt: current.updatedAt }));
    if (!saved) return;
    setAssistantSuggestion((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      if (part === "format") {
        next.format = null;
        next.clean = null;
      } else if (part === "clean") {
        next.clean = null;
        next.format = null;
      } else if (part === "links") {
        next.links = [];
        next.format = null;
        next.clean = null;
      } else if (part === "title") {
        next.title = null;
      } else if (part === "tags") {
        next.tags = [];
      }
      return next;
    });
  }

  function dismissAssistantSuggestions(): void {
    setAssistantSuggestion(null);
    setAssistantForNoteId(null);
    setAssistantError("");
  }

  function assistantPartVisible(suggestion: AssistantSuggestion, part: SuggestionPart): boolean {
    switch (part) {
      case "format":
        return suggestion.format !== null;
      case "clean":
        return suggestion.clean !== null;
      case "title":
        return suggestion.title !== null;
      case "tags":
        return suggestion.tags.length > 0;
      case "links":
        return suggestion.links.length > 0;
      default:
        return false;
    }
  }

  function assistantPartPreview(suggestion: AssistantSuggestion, part: SuggestionPart): string {
    switch (part) {
      case "format":
        return suggestion.format ?? "";
      case "clean":
        return suggestion.clean ?? "";
      case "title":
        return suggestion.title ?? "";
      case "tags":
        return suggestion.tags.join("、");
      case "links":
        return suggestion.links.map((title) => `[[${title}]]`).join(" ");
      default:
        return "";
    }
  }


  useEffect(() => {
    if (!focusBody || !note) return;
    const handle = window.requestAnimationFrame(() => {
      sourceRef.current?.focus();
      onBodyFocusHandled?.();
    });
    return () => window.cancelAnimationFrame(handle);
  }, [focusBody, note, id, onBodyFocusHandled]);

  function onSourcePaste(event: React.ClipboardEvent<HTMLTextAreaElement>): void {
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    const area = event.currentTarget;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const nextBody = area.value.slice(0, start) + text + area.value.slice(end);
    const suggestedTitle = titleFromBodyIfUnnamed(note?.title ?? "", nextBody);
    caret.current = start + text.length;
    if (suggestedTitle) edit({ body: nextBody, title: suggestedTitle });
    else edit({ body: nextBody });
  }

  function onSourceKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== "Tab") return;
    const area = event.currentTarget;
    const lineStart = area.value.lastIndexOf("\n", area.selectionStart - 1) + 1;
    const lineEndIndex = area.value.indexOf("\n", area.selectionStart);
    const lineEnd = lineEndIndex === -1 ? area.value.length : lineEndIndex;
    const expanded = expandSlashLine(area.value.slice(lineStart, lineEnd));
    if (expanded === null) return;
    event.preventDefault();
    caret.current = lineStart + expanded.length;
    edit({ body: area.value.slice(0, lineStart) + expanded + area.value.slice(lineEnd) });
  }

  if (!note && draft.error) return <p className="loading">{draft.error}</p>;
  if (!note) return <p className="loading">正在把紙攤開…</p>;

  const showSource = mode !== "preview";
  const showPreview = mode !== "source";

  return (
    <section className="write-layout">
      <div className="sheet" ref={editorRef} data-paper={note.paper} data-editor-keyboard>
        <div className="sheet-toolbar">
          <input className="title-input" value={note.title} aria-label="標題" onChange={(event) => edit({ title: event.target.value })} />
          <div className="mode-switch" role="group" aria-label="Markdown 模式">
            {(["source", "split", "preview"] as const).map((item) => (
              <button key={item} type="button" data-mode={item} className={mode === item ? "is-on" : ""} onClick={() => onMode(item)}>
                {item === "source" ? "來源" : item === "split" ? "並排" : "預覽"}
              </button>
            ))}
          </div>
          <span className="save-state" data-save-state={draft.saveState}>{status}</span>
          {showSendToOrbita ? (
            <span className="send-orbita-wrap sheet-toolbar-orbita">
              <button
                type="button"
                className="touch-target"
                data-send-to-orbita
                onClick={() => {
                  if (!window.confirm("把這張送到 Orbita？本機這張會移除。")) return;
                  setOrbitaSendStatus("");
                  void draft.flush().then(() => api.sendToOrbita(note.id)).then(onDeleted).catch((reason: unknown) => {
                    const message = reason instanceof Error ? reason.message : "無法送到 Orbita";
                    const status = message.includes("本機") ? message : `${message}（本機這張還在）`;
                    setOrbitaSendStatus(status);
                    onError(message);
                  });
                }}
              >
                送到 Orbita
              </button>
              {orbitaSendStatus ? (
                <span data-send-orbita-status role="status" aria-live="polite">
                  {orbitaSendStatus}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        <MetadataPanel note={note} onPatch={patchMetadata} />
        <div className={`editor-grid is-${mode}`}>
          {showSource ? (
            <textarea
              ref={sourceRef}
              className="source"
              aria-label="Markdown 來源"
              value={note.body}
              onChange={(event) => edit({ body: event.target.value })}
              onPaste={onSourcePaste}
              onKeyDown={onSourceKeyDown}
              spellCheck={false}
            />
          ) : null}
          {showPreview ? (
            <div className="preview">
              <NoteBody
                body={previewBody}
                onToggleTask={(line, done) => edit({ body: setTaskDone(note.body, line, done) })}
                onWikilink={openWikilink}
                resolveWikilinkId={vaultReady ? resolveWikilinkId : undefined}
              />
            </div>
          ) : null}
        </div>
      </div>
      <aside className="meta">
        <div className="assistant-panel">
          <div className="assistant-panel-head">
            <span>助手</span>
            <button
              type="button"
              className="touch-target"
              data-assistant-suggest
              disabled={assistantBusy}
              onClick={() => void requestAssistantSuggestions()}
            >
              {assistantBusy ? "正在想…" : "請給建議"}
            </button>
          </div>
          {assistantError ? <p className="assistant-error">{assistantError}</p> : null}
          {assistantSuggestion ? (
            <div className="assistant-suggestions">
              {assistantPartVisible(assistantSuggestion, "format") ? (
                <article className="assistant-card" data-assistant-part="format">
                  <header>整理內文</header>
                  <p className="assistant-preview">{assistantPartPreview(assistantSuggestion, "format")}</p>
                  <button type="button" data-assistant-accept="format" onClick={() => void acceptAssistantPart("format")}>接受</button>
                </article>
              ) : null}
              {assistantPartVisible(assistantSuggestion, "tags") ? (
                <article className="assistant-card" data-assistant-part="tags">
                  <header>建議標籤</header>
                  <p className="assistant-preview">{assistantPartPreview(assistantSuggestion, "tags")}</p>
                  <button type="button" data-assistant-accept="tags" onClick={() => void acceptAssistantPart("tags")}>接受</button>
                </article>
              ) : null}
              {assistantPartVisible(assistantSuggestion, "links") ? (
                <article className="assistant-card" data-assistant-part="links">
                  <header>建議連結</header>
                  <p className="assistant-preview">{assistantPartPreview(assistantSuggestion, "links")}</p>
                  <button type="button" data-assistant-accept="links" onClick={() => void acceptAssistantPart("links")}>接受</button>
                </article>
              ) : null}
              {assistantPartVisible(assistantSuggestion, "title") ? (
                <article className="assistant-card" data-assistant-part="title">
                  <header>建議標題</header>
                  <p className="assistant-preview">{assistantPartPreview(assistantSuggestion, "title")}</p>
                  <button type="button" data-assistant-accept="title" onClick={() => void acceptAssistantPart("title")}>接受</button>
                </article>
              ) : null}
              {assistantPartVisible(assistantSuggestion, "clean") ? (
                <article className="assistant-card" data-assistant-part="clean">
                  <header>清理網頁殘渣</header>
                  <p className="assistant-preview">{assistantPartPreview(assistantSuggestion, "clean")}</p>
                  <button type="button" data-assistant-accept="clean" onClick={() => void acceptAssistantPart("clean")}>接受</button>
                </article>
              ) : null}
              <button type="button" className="assistant-dismiss" data-assistant-dismiss onClick={dismissAssistantSuggestions}>
                放下
              </button>
            </div>
          ) : null}
        </div>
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
          void changeMeta(() => api.addTag(note.id, name)).then((saved) => {
            if (saved) setTagDraft("");
          });
        }}>
          <span>標籤</span>
          <div className="chips">
            {note.tags.map((name) => (
              <button type="button" key={name} onClick={() => void changeMeta(() => api.removeTag(note.id, name))}>{name} ×</button>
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
                {link.kind !== "wikilink" ? <button type="button" onClick={() => void changeMeta(async () => {
                  await api.removeLink(link.id);
                  return api.note(note.id);
                })}>移除</button> : null}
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
              void changeMeta(() => api.addLink(note.id, linkTarget, "related"));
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
  const [editing, setEditing] = useState(false);
  const draft = useDraftSaver(id);
  const note = draft.note;
  const [vaultNotes, setVaultNotes] = useState<NoteSummary[]>([]);
  const [vaultReady, setVaultReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setVaultReady(false);
    void api
      .notes({ archived: true })
      .then((result) => {
        if (cancelled) return;
        setVaultNotes(result.notes);
        setVaultReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setVaultNotes([]);
        setVaultReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id, note?.updatedAt]);
  useEffect(() => {
    document.body.classList.add("is-sticky");
    return () => document.body.classList.remove("is-sticky");
  }, []);

  async function close(): Promise<void> {
    await draft.flush();
    if ("__TAURI_INTERNALS__" in window) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
      return;
    }
    window.close();
  }

  if (!note && draft.error) return <p className="sticky-sheet">{draft.error}</p>;
  if (!note) return <p className="sticky-sheet">正在取出這張便條…</p>;
  return (
    <article className="sticky-sheet" data-paper={note.paper}>
      <header data-tauri-drag-region>
        <strong data-tauri-drag-region>{note.title}</strong>
        <button onClick={() => void close()} aria-label="關閉便條">×</button>
      </header>
      {draft.error ? <p className="sticky-error">{draft.error}</p> : null}
      {editing ? (
        <textarea value={note.body} aria-label="便條內文" onChange={(event) => draft.edit({ body: event.target.value }, 400)} />
      ) : (
        <div onDoubleClick={() => setEditing(true)}>
          <NoteBody
            body={note.body}
            onToggleTask={(line, done) => draft.edit({ body: setTaskDone(note.body, line, done) }, 400)}
            onWikilink={(title) => {
              const targetId = noteIdForWikilinkTitle(vaultNotes, title, note.id);
              if (targetId) void openSticky(targetId, title);
            }}
            resolveWikilinkId={vaultReady ? (title) => noteIdForWikilinkTitle(vaultNotes, title, note.id) : undefined}
          />
        </div>
      )}
      <footer>
        <button onClick={() => setEditing((value) => !value)}>{editing ? "看預覽" : "改來源"}</button>
      </footer>
    </article>
  );
}

function CommandPalette({ commands, onClose }: { commands: { title: string; run: () => void }[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const shown = filterCommands(commands, query);
  useEffect(() => setIndex(0), [query]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="modal palette"
        role="dialog"
        aria-label="命令面板"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setIndex((value) => Math.min(shown.length - 1, value + 1));
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setIndex((value) => Math.max(0, value - 1));
          }
          if (event.key === "Enter" && shown[index]) {
            event.preventDefault();
            shown[index].run();
            onClose();
          }
        }}
      >
        <input autoFocus aria-label="找命令" value={query} placeholder="找一個動作" onChange={(event) => setQuery(event.target.value)} />
        <ul className="palette-list">
          {shown.map((command, item) => (
            <li key={command.title}>
              <button type="button" className={item === index ? "is-on" : ""} onMouseEnter={() => setIndex(item)} onClick={() => { command.run(); onClose(); }}>
                {command.title}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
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
        <p>指令裡的 <code>{"{{file}}"}</code> 會換成暫存的 Markdown。代理改完檔案、結束代碼為 0，內容就寫回資料庫。也可以用環境變數 <code>MYNOTE_FILE</code>。若這段時間紙被改過，不會覆蓋，暫存檔會留在錯誤訊息裡的路徑。</p>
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

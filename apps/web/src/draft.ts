import { reconcileNote } from "@mynote/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type NoteDetail } from "./api";

/** Values for `.save-state` `data-save-state` in the write toolbar (pending / saved / error). */
export type DraftSaveState = "idle" | "pending" | "saved" | "error";

export function useDraftSaver(id: string, onSaved?: () => void) {
  const [note, setNote] = useState<NoteDetail | null>(null);
  const [status, setStatus] = useState("讀取紙張…");
  const [saveState, setSaveState] = useState<DraftSaveState>("idle");
  const [error, setError] = useState("");
  const noteRef = useRef<NoteDetail | null>(null);
  const revisions = useRef<Record<string, string>>({});
  const dirty = useRef(false);
  const timer = useRef(0);
  const tail = useRef(Promise.resolve());
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const persistRef = useRef<(draft: NoteDetail) => Promise<void>>(async () => {});
  persistRef.current = async (draft) => {
    const sent = {
      title: draft.title,
      body: draft.body,
      columnKey: draft.columnKey,
      paper: draft.paper,
      pinned: draft.pinned,
      archived: draft.archived,
      posX: draft.posX,
      posY: draft.posY,
    };
    const payload = {
      ...sent,
      width: draft.width,
      height: draft.height,
      expectedUpdatedAt: revisions.current[draft.id],
    };
    const finish = (saved: NoteDetail) => {
      revisions.current[draft.id] = saved.updatedAt;
      const local = noteRef.current;
      if (!local || local.id !== draft.id) return;
      const drifted = dirty.current
        || local.title !== sent.title
        || local.body !== sent.body
        || local.columnKey !== sent.columnKey
        || local.paper !== sent.paper
        || local.pinned !== sent.pinned
        || local.archived !== sent.archived
        || local.posX !== sent.posX
        || local.posY !== sent.posY;
      const next = reconcileNote(local, saved, drifted);
      if (!next) return;
      noteRef.current = next;
      setNote(next);
    };
    setSaveState("pending");
    setStatus("儲存中");
    try {
      finish(await api.patch(draft.id, payload));
      setSaveState("saved");
      setStatus("已收好");
      setError("");
      onSavedRef.current?.();
    } catch (reason) {
      const code = (reason as { status?: number }).status;
      if (code === 409) {
        try {
          const fresh = await api.note(draft.id);
          const same = fresh.title === sent.title && fresh.body === sent.body
            && fresh.columnKey === sent.columnKey && fresh.paper === sent.paper
            && fresh.pinned === sent.pinned && fresh.archived === sent.archived;
          if (same) {
            finish(fresh);
            setSaveState("saved");
            setStatus("已收好");
            setError("");
            return;
          }
          finish(await api.patch(draft.id, { ...payload, expectedUpdatedAt: fresh.updatedAt }));
          setSaveState("saved");
          setStatus("已收好");
          setError("");
          onSavedRef.current?.();
          return;
        } catch (retry) {
          dirty.current = true;
          const message = retry instanceof Error ? retry.message : "儲存失敗";
          setSaveState("error");
          setStatus(message);
          setError(message);
          return;
        }
      }
      dirty.current = true;
      const message = reason instanceof Error ? reason.message : "儲存失敗";
      setSaveState("error");
      setStatus(message);
      setError(message);
    }
  };

  const enqueueRef = useRef<(draft: NoteDetail) => Promise<void>>(async () => {});
  enqueueRef.current = (draft) => {
    const snapshot = { ...draft };
    tail.current = tail.current.then(() => persistRef.current(snapshot)).catch(() => undefined);
    return tail.current;
  };

  useEffect(() => {
    let cancelled = false;
    window.clearTimeout(timer.current);
    if (noteRef.current && noteRef.current.id !== id) {
      noteRef.current = null;
      setNote(null);
      setStatus("讀取紙張…");
    }
    api.note(id).then((loaded) => {
      if (cancelled) return;
      revisions.current[loaded.id] = loaded.updatedAt;
      if (noteRef.current?.id === loaded.id && dirty.current) return;
      noteRef.current = loaded;
      setNote(loaded);
      setSaveState("saved");
      setStatus("已攤開");
      setError("");
    }).catch((reason: Error) => {
      if (!cancelled) setError(reason.message);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer.current);
      const draft = noteRef.current;
      if (draft && draft.id === id && dirty.current) {
        dirty.current = false;
        void enqueueRef.current({ ...draft });
      }
    };
  }, [id]);

  const edit = useCallback((partial: Partial<NoteDetail>, delay = 450) => {
    const current = noteRef.current;
    if (!current) return;
    const next = { ...current, ...partial };
    noteRef.current = next;
    setNote(next);
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const latest = noteRef.current;
      if (!latest || !dirty.current) return;
      dirty.current = false;
      setStatus("正在收進抽屜…");
      void enqueueRef.current({ ...latest });
    }, delay);
  }, []);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const latest = noteRef.current;
    if (latest && dirty.current) {
      dirty.current = false;
      setStatus("正在收進抽屜…");
      void enqueueRef.current({ ...latest });
    }
    let pending = tail.current;
    await pending;
    while (tail.current !== pending) {
      pending = tail.current;
      await pending;
    }
  }, []);

  const adopt = useCallback((saved: NoteDetail) => {
    revisions.current[saved.id] = saved.updatedAt;
    const local = noteRef.current;
    if (!local || local.id !== saved.id) return;
    const next = reconcileNote(local, saved, dirty.current);
    if (!next) return;
    noteRef.current = next;
    setNote(next);
  }, []);

  return { note, status, saveState, error, edit, flush, adopt };
}

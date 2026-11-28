// Session state: what the screens are doing right now (lost on reload), settings and the API key, with one change signal
// for React. The learner's data is not here; it lives in the database (db.ts) and reaches the screens through data-context.tsx.
import { useSyncExternalStore } from "react";
import type { ModelKey } from "./ai";
import type { Partner, Store } from "./types";

/* ---------- small helpers ---------- */
export const clip = (s: unknown, n: number) => String(s == null ? "" : s).slice(0, n);
export const shortDate = (ms: number) => { const d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate(); };
export const lsGet = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) || "null") as T | null; } catch { return null; } };
export const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
export const lsDel = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
export const K = { settings: "hitokoto-settings", key: "hitokoto-api-key", talk: "hitokoto-talk" };

/* ---------- settings and key (small, synchronous, kept in localStorage) ---------- */
export interface Settings { autoplay: boolean; showJa: boolean; chatModel: ModelKey; reviewModel: ModelKey }
export const settings: Settings = Object.assign({ autoplay: true, showJa: false, chatModel: "haiku", reviewModel: "opus" } as Settings, lsGet<Partial<Settings>>(K.settings) || {});
export const saveSettings = () => { lsSet(K.settings, settings); emit(); };

export const key = { value: (() => { try { return localStorage.getItem(K.key) || ""; } catch { return ""; } })() };
export function setKey(v: string) { key.value = v; try { if (v) localStorage.setItem(K.key, v); else localStorage.removeItem(K.key); } catch { /* ignore */ } emit(); }

/* ---------- screen state ---------- */
export interface TalkItem { who: "ai" | "me"; text?: string; en?: string; ja?: string; hints?: { en: string; ja: string }[]; showJa?: boolean }
export interface ReviewResult {
  summary: string; good: string[]; ids: string[]; retries: { id: string; ok: boolean }[]; facts: string[];
  step?: { title: string; passed: boolean; courseDone: boolean }; scene?: { title: string; passed: boolean }; person?: string;
  level?: { from: number; to: number; almost: boolean };
}
export interface Talk {
  cat: string; kind: "step" | "scene" | "person" | "free"; stepId: string; sceneId: string; personId: string; partner: Partner | null; hintCount: number;
  phase: "chat" | "reviewing" | "review"; system: string; msgs: { role: "user" | "assistant"; content: string | unknown[] }[]; items: TalkItem[]; targets: string[];
  scene: string; goal: string; done: boolean; busy: boolean; err: string; draft: string; hintsOpen: boolean; review: ReviewResult | null; ctl?: AbortController;
}
/** The practice card on screen. `learn` is fixed when the card is chosen, so a database update cannot flip it mid-answer. */
export interface Quiz { id: string; learn: boolean; answer: string; result: { ok: boolean; note: string } | null; busy: boolean; gaveUp: boolean; err: string }

export const ui = {
  ready: false,
  fatal: "",
  view: "talk" as "talk" | "notes" | "retry" | "settings",
  talk: null as Talk | null,
  editProfile: false,
  plan: { busy: false, err: "", sel: null as string | null, open: false, past: false, confirm: "" as "" | "redo" | "delete" },
  scene: { adding: false, busyId: "", err: "", open: "" },
  fix: { id: "", busy: false, err: "" },
  quiz: null as Quiz | null,
  quizMode: "" as "" | "mistake" | "bank",
  notes: { cat: null as string | null, sort: "new" as "new" | "many" },
  set: { keyMsg: "", keyOk: false, testing: false, backupMsg: "", pending: null as Store | null },
  mic: { lang: "", msg: "" },
  banner: { offline: typeof navigator !== "undefined" && !navigator.onLine, update: false },
  shell: { canInstall: false, persisted: null as boolean | null },
};

/* ---------- change signal ---------- */
let version = 0;
const listeners = new Set<() => void>();
export function emit() { version++; listeners.forEach((f) => f()); }
/** Re-render the calling component whenever app state changes. */
export function useApp() { return useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => version); }

/** Values the non-React modules need without touching the database (kept current by DataProvider). */
export const live = { level: 2 };

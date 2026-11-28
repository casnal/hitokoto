// App state: the learner's data (durable) and the state of the screens (lost on reload), with one change signal for React.
import { useSyncExternalStore } from "react";
import { emptyStore } from "./data";
import { persist } from "./db";
import type { ModelKey } from "./ai";
import type { Partner, Phrase, Store } from "./types";

/* ---------- small helpers ---------- */
export const clip = (s: unknown, n: number) => String(s == null ? "" : s).slice(0, n);
export function dayStr(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export const shortDate = (ms: number) => { const d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate(); };
export const lsGet = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) || "null") as T | null; } catch { return null; } };
export const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
export const lsDel = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
export const K = { settings: "hitokoto-settings", key: "hitokoto-api-key", talk: "hitokoto-talk" };

/* ---------- the learner's data ---------- */
export let store: Store = emptyStore();
export function setStore(s: Store) { store = s; }

export interface Settings { autoplay: boolean; showJa: boolean; chatModel: ModelKey; reviewModel: ModelKey }
export const settings: Settings = Object.assign({ autoplay: true, showJa: false, chatModel: "haiku", reviewModel: "opus" } as Settings, lsGet<Partial<Settings>>(K.settings) || {});
export const saveSettings = () => { lsSet(K.settings, settings); emit(); };

export const key = { value: (() => { try { return localStorage.getItem(K.key) || ""; } catch { return ""; } })() };
export function setKey(v: string) { key.value = v; try { if (v) localStorage.setItem(K.key, v); else localStorage.removeItem(K.key); } catch { /* ignore */ } emit(); }

/* ---------- screen state ---------- */
export interface TalkItem { who: "ai" | "me"; text?: string; en?: string; ja?: string; hints?: { en: string; ja: string }[]; showJa?: boolean }
export interface ReviewResult {
  summary: string; good: string[]; ids: string[]; retries: { id: string; ok: boolean }[]; facts: string[];
  step?: { title: string; passed: boolean }; scene?: { title: string; passed: boolean }; person?: string;
  level?: { from: number; to: number; almost: boolean };
}
export interface Talk {
  cat: string; kind: "step" | "scene" | "person" | "free"; stepId: string; sceneId: string; personId: string; partner: Partner | null; hintCount: number;
  phase: "chat" | "reviewing" | "review"; system: string; msgs: { role: "user" | "assistant"; content: string | unknown[] }[]; items: TalkItem[]; targets: string[];
  scene: string; goal: string; done: boolean; busy: boolean; err: string; draft: string; hintsOpen: boolean; review: ReviewResult | null; ctl?: AbortController;
}
export interface Quiz { id: string; answer: string; result: { ok: boolean; note: string } | null; busy: boolean; gaveUp: boolean; err: string }

export const ui = {
  ready: false,
  view: "talk" as "talk" | "notes" | "retry" | "settings",
  talk: null as Talk | null,
  editProfile: false,
  plan: { busy: false, err: "", sel: null as string | null, open: false },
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
/** Persist the learner's data and refresh the screens. */
export function save() { void persist(store); emit(); }

/* ---------- views onto the data ---------- */
export const allPhrases = () => Object.values(store.phrases);
export const phraseById = (id: string): Phrase | undefined => store.phrases[id];
export const withErr = () => allPhrases().filter((p) => p.err);                    // the mistake notebook
export const openErr = () => withErr().filter((p) => !p.mastered);
export const ownPhrases = () => allPhrases().filter((p) => p.src !== "mistake");   // sentences prepared for the learner
export const openOwn = () => ownPhrases().filter((p) => !p.mastered);
export const courseSteps = () => (store.course ? store.course.steps : []);
export const stepIndex = (id: string) => courseSteps().findIndex((x) => x.id === id);
export const myScenes = () => Object.values(store.scenes).sort((a, b) => b.at - a.at);
export const errCount = (p: Phrase) => (p.err ? p.err.count : 0);

export function addFact(text: string, src: "talk" | "fix") {
  text = clip(text, 120).trim();
  if (!text || store.profile.facts.some((f) => f.text === text)) return;
  store.profile.facts = [...store.profile.facts, { id: "f" + Date.now().toString(36), text, src, at: Date.now() }].slice(-60);
}
export function addUsage(model: string, inTok: number, outTok: number) {
  const u = store.usage[model] || (store.usage[model] = { in: 0, out: 0 });
  u.in += inTok; u.out += outTok; void persist(store);
}
export function markDay() { const t = dayStr(); if (!store.stats.days.includes(t)) store.stats.days = [...store.stats.days, t].slice(-365); }
export function streak() {
  const set = new Set(store.stats.days), d = new Date();
  if (!set.has(dayStr(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (set.has(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ---------- level: how hard the partner talks, adjusted after every conversation ---------- */
export const levelNow = () => Math.min(5, Math.max(1, Math.round(store.level.n || 2)));
export function updateLevel(turns: number, mistakes: number, japanese: number, hints: number) {
  const from = levelNow(); let n = from, up = store.level.up || 0;
  if (turns >= 3) {
    const hard = mistakes / turns >= 0.7 || japanese / turns >= 0.34 || hints / turns >= 0.6;
    const easy = turns >= 4 && mistakes / turns <= 0.25 && japanese === 0 && hints / turns <= 0.2;
    if (hard) { n = Math.max(1, n - 1); up = 0; }
    else if (easy) { up += 1; if (up >= 2) { n = Math.min(5, n + 1); up = 0; } }
  }
  store.level = { n, up };
  return { from, to: n, almost: n === from && up === 1 };
}

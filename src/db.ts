// The database is the source of truth. Screens subscribe to it with live queries (data-context.tsx); actions change it in
// transactions (logic.ts). Nothing about the learner is held in memory between the two.
import Dexie, { type Table } from "dexie";
import { emptyStore, migrate, repair, VERSION } from "./data";
import type { Check, Course, Episode, Heard, Transcript, Level, Person, Phrase, Profile, Scene, SoundReport, Stats, Store, TalkLog, Usage } from "./types";

/** Single-row values, stored by key in the `kv` table. */
export interface KV { meta: { v: number }; profile: Profile; stats: Stats; level: Level; usage: Usage; course: Course | null; history: Course[]; sounds: SoundReport | null }
const SINGLES = ["profile", "stats", "level", "usage", "course", "history", "sounds"] as const;
/** Tables of records keyed by id. */
const TABLES = ["phrases", "scenes", "people", "talks", "heard", "checks", "episodes", "transcripts"] as const;
const LS = { data: "hitokoto-data", v1copy: "hitokoto-data-v1", moved: "hitokoto-data-moved-to-idb", beforeImport: "hitokoto-data-before-import", beforeImportAt: "hitokoto-data-before-import-at" };

class HitokotoDB extends Dexie {
  phrases!: Table<Phrase, string>;
  scenes!: Table<Scene, string>;
  people!: Table<Person, string>;
  talks!: Table<TalkLog, string>;
  heard!: Table<Heard, string>;
  checks!: Table<Check, string>;
  episodes!: Table<Episode, string>;
  transcripts!: Table<Transcript, string>;
  kv!: Table<{ k: string; v: unknown }, string>;
  constructor() {
    super("hitokoto");
    this.version(1).stores({ phrases: "id, src, stepId, sceneId", scenes: "id", people: "id", kv: "k" });
    this.version(2).stores({ talks: "id, at", heard: "id, at", checks: "id, at" });       // progress and pronunciation records
    this.version(3).stores({ phrases: "id, src, stepId, sceneId, episodeId", episodes: "id" });   // stories
    this.version(4).stores({ transcripts: "id, at" });                                     // full conversation records
  }
}
export const db = new HitokotoDB();
const tables = () => [...TABLES.map((t) => db[t] as Table<{ id: string }, string>), db.kv];

const defaults = (): Omit<KV, "meta"> => { const e = emptyStore(); return { profile: e.profile, stats: e.stats, level: e.level, usage: e.usage, course: e.course, history: e.history, sounds: e.sounds }; };
export async function kvGet<K extends keyof Omit<KV, "meta">>(k: K): Promise<KV[K]> {
  const r = await db.kv.get(k);
  return (r ? r.v : defaults()[k]) as KV[K];
}
export const kvSet = <K extends keyof KV>(k: K, v: KV[K]) => db.kv.put({ k, v });
/** Read, change and write one single-row value in a transaction. `fn` may mutate its argument or return a new value. */
export function kvUpdate<K extends keyof Omit<KV, "meta">>(k: K, fn: (v: KV[K]) => KV[K] | void): Promise<void> {
  return db.transaction("rw", db.kv, async () => { const v = await kvGet(k); const n = fn(v); await kvSet(k, n === undefined ? v : n); });
}

const lsRead = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const lsWrite = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const lsDrop = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

/** Everything in the database as one object: for backups and for migrating between data versions. */
export async function readAll(): Promise<Store> {
  return db.transaction("r", tables(), async () => {
    const kv = new Map((await db.kv.toArray()).map((r) => [r.k, r.v]));
    const raw: Record<string, unknown> = { v: (kv.get("meta") as { v: number } | undefined)?.v ?? VERSION };
    for (const k of SINGLES) raw[k] = kv.get(k);
    for (const t of TABLES) raw[t] = Object.fromEntries((await (db[t] as Table<{ id: string }, string>).toArray()).map((r) => [r.id, r]));
    return repair(raw);
  });
}
async function writeAll(s: Store): Promise<void> {
  await db.transaction("rw", tables(), async () => {
    await Promise.all(tables().map((t) => t.clear()));
    for (const t of TABLES) await (db[t] as Table<{ id: string }, string>).bulkPut(Object.values(s[t]));
    await db.kv.bulkPut([{ k: "meta", v: { v: s.v } }, ...SINGLES.map((k) => ({ k: k as string, v: s[k] as unknown }))]);
  });
}

/**
 * Open the database and bring its contents to the current data version.
 * The first run after the move from localStorage brings that data across; the old copy stays under another key.
 */
export async function initDb(): Promise<void> {
  await db.open();
  const meta = (await db.kv.get("meta"))?.v as { v: number } | undefined;
  if (!meta) {
    const old = lsRead(LS.data) as { v?: number } | null;
    if (old && !old.v && !lsRead(LS.v1copy)) lsWrite(LS.v1copy, old);       // keep untouched version-1 data once
    await writeAll(old ? migrate(old) : emptyStore());
    if (old) { lsWrite(LS.moved, old); try { localStorage.removeItem(LS.data); } catch { /* ignore */ } }
  } else if (meta.v < VERSION) {
    await writeAll(migrate(await readAll()));
  }
}

/** Replace everything (restoring a backup). What was there is kept for one step of undo, if the browser has room for it. */
export async function replaceAll(next: Store): Promise<void> {
  const before = await readAll();
  lsDrop(LS.beforeImport); lsDrop(LS.beforeImportAt);           // never leave an older copy that looks like this one
  lsWrite(LS.beforeImport, before);
  if (localStorage.getItem(LS.beforeImport) != null) lsWrite(LS.beforeImportAt, Date.now());
  await writeAll(next);
}
/** When the data kept by the last restore was replaced (0 if the copy predates the time being kept); null if there is no copy. */
export function undoAt(): number | null {
  try { if (localStorage.getItem(LS.beforeImport) == null) return null; } catch { return null; }
  const at = lsRead(LS.beforeImportAt); return typeof at === "number" ? at : 0;
}
/** Go back to the data as it was before the last restore. The copy is used up. */
export async function undoRestore(): Promise<boolean> {
  const raw = lsRead(LS.beforeImport); if (!raw) return false;
  await writeAll(migrate(raw));
  lsDrop(LS.beforeImport); lsDrop(LS.beforeImportAt);
  return true;
}

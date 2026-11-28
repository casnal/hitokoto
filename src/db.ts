// Durable storage. While the app runs, the in-memory store (state.ts) is the source of truth; this module loads it at
// start and writes changes back record by record, so a change to one phrase rewrites one row, not the whole data set.
import Dexie, { type Table } from "dexie";
import { emptyStore, migrate, repair } from "./data";
import type { Person, Phrase, Scene, Store } from "./types";

const LS = { data: "hitokoto-data", v1copy: "hitokoto-data-v1", moved: "hitokoto-data-moved-to-idb", beforeImport: "hitokoto-data-before-import" };
const SINGLES = ["profile", "stats", "level", "usage", "course"] as const;
const TABLES = ["phrases", "scenes", "people"] as const;

class HitokotoDB extends Dexie {
  phrases!: Table<Phrase, string>;
  scenes!: Table<Scene, string>;
  people!: Table<Person, string>;
  kv!: Table<{ k: string; v: unknown }, string>;
  constructor() {
    super("hitokoto");
    this.version(1).stores({ phrases: "id, src, stepId, sceneId", scenes: "id", people: "id", kv: "k" });
  }
}

let db: HitokotoDB | null = null;
let useLocalStorage = false;                 // fallback when IndexedDB cannot be opened (some private modes)
const written = new Map<string, string>();   // what storage holds now, as JSON per record, to find what changed
let queue: Promise<void> = Promise.resolve();

const lsRead = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const lsWrite = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

function remember(s: Store) {
  written.clear();
  for (const t of TABLES) for (const [id, r] of Object.entries(s[t])) written.set(t + ":" + id, JSON.stringify(r));
  for (const k of SINGLES) written.set("kv:" + k, JSON.stringify(s[k]));
  written.set("kv:meta", JSON.stringify({ v: s.v }));
}

async function readAll(d: HitokotoDB): Promise<Store | null> {
  const kv = new Map((await d.kv.toArray()).map((r) => [r.k, r.v]));
  if (!kv.has("meta")) return null;
  const raw: Record<string, unknown> = { v: (kv.get("meta") as { v: number }).v };
  for (const k of SINGLES) raw[k] = kv.get(k);
  for (const t of TABLES) raw[t] = Object.fromEntries((await d[t].toArray()).map((r) => [r.id, r]));
  return repair(raw);
}

async function writeAll(d: HitokotoDB, s: Store) {
  await d.transaction("rw", d.phrases, d.scenes, d.people, d.kv, async () => {
    await Promise.all([d.phrases.clear(), d.scenes.clear(), d.people.clear(), d.kv.clear()]);
    await d.phrases.bulkPut(Object.values(s.phrases));
    await d.scenes.bulkPut(Object.values(s.scenes));
    await d.people.bulkPut(Object.values(s.people));
    await d.kv.bulkPut([{ k: "meta", v: { v: s.v } }, ...SINGLES.map((k) => ({ k: k as string, v: s[k] as unknown }))]);
  });
  remember(s);
}

/** Load the store. The first run after the move to IndexedDB brings over what localStorage held, migrated to the current version. */
export async function loadStore(): Promise<Store> {
  try {
    db = new HitokotoDB();
    await db.open();
    const have = await readAll(db);
    if (have) { remember(have); return have; }
    const old = lsRead(LS.data) as { v?: number } | null;
    if (old && !old.v && !lsRead(LS.v1copy)) lsWrite(LS.v1copy, old);       // keep untouched version-1 data once
    const s = old ? migrate(old) : emptyStore();
    await writeAll(db, s);
    if (old) { lsWrite(LS.moved, old); try { localStorage.removeItem(LS.data); } catch { /* ignore */ } }   // the old copy stays, under a name that says where it went
    return s;
  } catch {
    db = null; useLocalStorage = true;
    return migrate(lsRead(LS.data));
  }
}

/** Write what changed since the last write. Calls are queued, so they never overlap. */
export function persist(s: Store): Promise<void> {
  if (useLocalStorage || !db) { lsWrite(LS.data, s); return Promise.resolve(); }
  const d = db;
  queue = queue.then(async () => {
    const puts: Record<(typeof TABLES)[number], unknown[]> = { phrases: [], scenes: [], people: [] };
    const dels: Record<(typeof TABLES)[number], string[]> = { phrases: [], scenes: [], people: [] };
    const kvPuts: { k: string; v: unknown }[] = [];
    const next = new Map<string, string>();
    for (const t of TABLES) for (const [id, r] of Object.entries(s[t])) {
      const json = JSON.stringify(r); next.set(t + ":" + id, json);
      if (written.get(t + ":" + id) !== json) puts[t].push(JSON.parse(json));
    }
    for (const key of written.keys()) {
      const [t, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
      if (t !== "kv" && !next.has(key)) dels[t as (typeof TABLES)[number]].push(id);
    }
    for (const k of SINGLES) {
      const json = JSON.stringify(s[k]); next.set("kv:" + k, json);
      if (written.get("kv:" + k) !== json) kvPuts.push({ k, v: JSON.parse(json) });
    }
    next.set("kv:meta", JSON.stringify({ v: s.v }));
    if (written.get("kv:meta") !== next.get("kv:meta")) kvPuts.push({ k: "meta", v: { v: s.v } });
    await d.transaction("rw", d.phrases, d.scenes, d.people, d.kv, async () => {
      await d.phrases.bulkPut(puts.phrases as Phrase[]); await d.phrases.bulkDelete(dels.phrases);
      await d.scenes.bulkPut(puts.scenes as Scene[]); await d.scenes.bulkDelete(dels.scenes);
      await d.people.bulkPut(puts.people as Person[]); await d.people.bulkDelete(dels.people);
      await d.kv.bulkPut(kvPuts);
    });
    written.clear(); next.forEach((v, k) => written.set(k, v));
  }).catch(() => { /* a failed write is retried by the next save, which compares against what was last written */ });
  return queue;
}

/** Replace everything in storage (restoring a backup). The data being replaced is kept for one step of undo. */
export async function replaceAll(previous: Store, s: Store): Promise<void> {
  lsWrite(LS.beforeImport, previous);
  if (useLocalStorage || !db) { lsWrite(LS.data, s); return; }
  await queue;
  await writeAll(db, s);
}

export const storageKind = () => (useLocalStorage ? "localStorage" : "IndexedDB");

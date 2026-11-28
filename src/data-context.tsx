// The learner's data for the screens, kept current by live queries on the database.
import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, type ReactNode } from "react";
import { db, type KV } from "./db";
import { emptyStore } from "./data";
import { levelOf } from "./select";
import { live } from "./state";
import type { Check, Episode, Heard, Person, Phrase, Scene, TalkLog } from "./types";

export interface Data extends Omit<KV, "meta"> { phrases: Phrase[]; scenes: Scene[]; people: Person[]; talks: TalkLog[]; heard: Heard[]; checks: Check[]; episodes: Episode[] }
const Ctx = createContext<Data | null>(null);

/** Subscribes to each table; children render once every query has answered, and again whenever the database changes. */
export function DataProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const phrases = useLiveQuery(() => db.phrases.toArray());
  const scenes = useLiveQuery(() => db.scenes.toArray());
  const people = useLiveQuery(() => db.people.toArray());
  const talks = useLiveQuery(() => db.talks.orderBy("at").toArray());
  const heard = useLiveQuery(() => db.heard.orderBy("at").toArray());
  const checks = useLiveQuery(() => db.checks.orderBy("at").toArray());
  const episodes = useLiveQuery(() => db.episodes.toArray());
  const kv = useLiveQuery(() => db.kv.toArray());
  if (!phrases || !scenes || !people || !talks || !heard || !checks || !episodes || !kv) return <>{fallback}</>;
  const e = emptyStore(), m = new Map(kv.map((r) => [r.k, r.v]));
  const get = <K extends keyof Omit<KV, "meta">>(k: K): KV[K] => (m.has(k) ? m.get(k) : e[k]) as KV[K];
  const data: Data = { phrases, scenes, people, talks, heard, checks, episodes, sounds: get("sounds"), profile: get("profile"), stats: get("stats"), level: get("level"), usage: get("usage"), course: get("course"), history: get("history") };
  live.level = levelOf(data.level);          // the speech module reads this for its speaking rate
  return <Ctx.Provider value={data}>{children}</Ctx.Provider>;
}
export function useData(): Data {
  const d = useContext(Ctx);
  if (!d) throw new Error("useData must be used inside DataProvider");
  return d;
}

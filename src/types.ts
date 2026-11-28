// The learner's data (data version 3). `Store` is all of it as one object: the shape of a backup file and the input and
// output of migration (data.ts). In the database the same records live in tables and single-row values (db.ts).

export type PhraseSrc = "course" | "scene" | "mistake";
export interface PhraseErr { said: string; reason: string; cat: string; count: number; at: number; first: number; context: string }
/** One sentence the learner practises. Origin is `src`; `err` appears once it has been said wrongly; progress lives here only. */
export interface Phrase {
  id: string; en: string; ja: string; src: PhraseSrc;
  stepId?: string; sceneId?: string; err?: PhraseErr;
  seen: boolean; ok: number; mastered: boolean; quizAt: number; tryAt: number; at: number;
}
export interface Partner { name: string; ja: string }
export interface Step { id: string; title: string; goal: string; situation: string; passed: boolean; tries: number; partner?: Partner }
/** A course: `n` counts them (1 = the first). Finished courses move to `history` with `doneAt` set. */
export interface Course { n: number; made: number; steps: Step[]; doneAt?: number }
export interface Scene {
  id: string; kind: "past" | "future"; text: string; want: string; title: string; goal: string; situation: string;
  ready: boolean; tries: number; passed: boolean; at: number; partner?: Partner;
}
export interface Person { id: string; name: string; ja: string; memory: string[]; last: string; meets: number; at: number }
export interface Fact { id: string; text: string; src: "talk" | "fix"; at: number }
export interface Profile { fields: Record<string, string>; facts: Fact[] }
export interface Stats { days: string[]; convs: number; recentScenes: string[] }
export interface Level { n: number; up: number }
export type Usage = Record<string, { in: number; out: number }>;

export interface Store {
  v: number; profile: Profile; stats: Stats; level: Level; usage: Usage;
  phrases: Record<string, Phrase>; course: Course | null; history: Course[]; scenes: Record<string, Scene>; people: Record<string, Person>;
}

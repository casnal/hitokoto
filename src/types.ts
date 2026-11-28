// The learner's data (data version 6). `Store` is all of it as one object: the shape of a backup file and the input and
// output of migration (data.ts). In the database the same records live in tables and single-row values (db.ts).

export type PhraseSrc = "course" | "scene" | "episode" | "mistake";
export interface PhraseErr { said: string; reason: string; cat: string; count: number; at: number; first: number; context: string }
/** One sentence the learner practises. Origin is `src`; `err` appears once it has been said wrongly; progress lives here only. */
export interface Phrase {
  id: string; en: string; ja: string; src: PhraseSrc;
  stepId?: string; sceneId?: string; episodeId?: string; err?: PhraseErr;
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
/**
 * A story from the learner's own life, written in Japanese, turned into something they can tell in English.
 * Its sentences are phrases (src "episode"); `oneLine` is the one-sentence version for a passing mention.
 */
export interface Episode {
  id: string; text: string; title: string; tags: string[]; ready: boolean; level: number;
  oneLine: { en: string; ja: string }; keywords: string[]; questions: { q: string; qJa: string; a: string; aJa: string }[];
  /** times practised by retelling, and times told in a conversation */
  retells: number; told: number; at: number; toldAt?: number;
}
/**
 * The full record of one reviewed conversation, kept only when the learner turns it on in Settings, for judging the
 * quality of the partner and the review. `system` is the instruction the partner was given; `build` the app version.
 */
export interface Transcript {
  id: string; at: number; kind: string; scene: string; goal: string; partner: string; level: number; build: string; chatModel: string; reviewModel: string;
  system: string; hintCount: number;
  lines: { who: "ai" | "me"; text: string; ja?: string; ms?: number }[];
  review: { summary: string; mistakes: { said: string; correct: string; reason: string; cat: string }[]; facts: string[]; retries: { en: string; status: string }[]; stories: { title: string; status: string }[] };
}
export interface Person { id: string; name: string; ja: string; memory: string[]; last: string; meets: number; at: number }
export interface Fact { id: string; text: string; src: "talk" | "fix"; at: number }
export interface Profile { fields: Record<string, string>; facts: Fact[] }
export interface Stats { days: string[]; convs: number; recentScenes: string[] }
export interface Level { n: number; up: number }
export type Usage = Record<string, { in: number; out: number }>;

/** What one conversation looked like, for the progress charts. `english` = learner turns said in English; `ms` = average time to answer. */
export interface TalkLog { id: string; at: number; kind: string; turns: number; words: number; english: number; mistakes: number; hints: number; ms: number; level: number }
/** One spoken attempt at a known sentence or word, as the speech recogniser heard it. `misses` pairs what was meant with what was heard. */
export interface Heard { id: string; at: number; kind: "sentence" | "word"; phraseId?: string; target: string; heard: string; total: number; hit: number; misses: { want: string; got: string }[] }
export interface CheckAnswer { task: string; text: string; ms: number; spoken: boolean }
/** The result of one fixed-task check. Scores are 0 to 5. */
export interface Check {
  id: string; at: number; answers: CheckAnswer[]; convey: number; grammar: number; vocab: number; cefr: string;
  can: string[]; next: string[]; summary: string; notes: string[]; words: number; english: number; ms: number; heardRate: number | null;
}
export interface SoundReport { at: number; based: number; sounds: { label: string; examples: string[]; tip: string; drill: { en: string; ja: string }[] }[] }

export interface Store {
  v: number; profile: Profile; stats: Stats; level: Level; usage: Usage;
  phrases: Record<string, Phrase>; course: Course | null; history: Course[];
  talks: Record<string, TalkLog>; heard: Record<string, Heard>; checks: Record<string, Check>; sounds: SoundReport | null; scenes: Record<string, Scene>; people: Record<string, Person>; episodes: Record<string, Episode>; transcripts: Record<string, Transcript>;
}

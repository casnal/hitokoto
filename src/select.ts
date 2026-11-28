// Pure views onto the data: no storage, no React.
import type { Level, Phrase, Step } from "./types";

export const withErr = (ps: Phrase[]) => ps.filter((p) => p.err);                    // the mistake notebook
export const openErr = (ps: Phrase[]) => withErr(ps).filter((p) => !p.mastered);
export const ownPhrases = (ps: Phrase[]) => ps.filter((p) => p.src !== "mistake");   // sentences prepared for the learner
export const openOwn = (ps: Phrase[]) => ownPhrases(ps).filter((p) => !p.mastered);
export const errCount = (p: Phrase) => (p.err ? p.err.count : 0);
export const practised = (p: Phrase) => p.seen || p.mastered || !!p.err;

export function dayStr(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export const withToday = (days: string[]) => (days.includes(dayStr()) ? days : [...days, dayStr()].slice(-365));
export function streak(days: string[]) {
  const set = new Set(days), d = new Date();
  if (!set.has(dayStr(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (set.has(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** The level in use, 1 to 5. */
export const levelOf = (l: Level) => Math.min(5, Math.max(1, Math.round(l.n || 2)));
/** The level after a conversation: one hard conversation lowers it, two easy ones in a row raise it. */
export function nextLevel(l: Level, turns: number, mistakes: number, japanese: number, hints: number) {
  const from = levelOf(l); let n = from, up = l.up || 0;
  if (turns >= 3) {
    const hard = mistakes / turns >= 0.7 || japanese / turns >= 0.34 || hints / turns >= 0.6;
    const easy = turns >= 4 && mistakes / turns <= 0.25 && japanese === 0 && hints / turns <= 0.2;
    if (hard) { n = Math.max(1, n - 1); up = 0; }
    else if (easy) { up += 1; if (up >= 2) { n = Math.min(5, n + 1); up = 0; } }
  }
  return { level: { n, up }, from, to: n, almost: n === from && up === 1 };
}

const byOldestTry = (a: Phrase, b: Phrase) => (a.tryAt || 0) - (b.tryAt || 0) || errCount(b) - errCount(a);
/** What the partner should get the learner to say: sentences for this step or scene, plus ones they got wrong before. */
export function pickTargets(ps: Phrase[], at: { stepId?: string; sceneId?: string }): Phrase[] {
  const pick = (list: Phrase[], n: number, taken: Set<string>) => list.filter((p) => !taken.has(p.id)).sort(byOldestTry).slice(0, n);
  if (at.stepId || at.sceneId) {
    const own = pick(openOwn(ps).filter((p) => (at.sceneId ? p.sceneId === at.sceneId : p.stepId === at.stepId)), 4, new Set());
    return [...own, ...pick(openErr(ps), 1, new Set(own.map((p) => p.id)))];
  }
  const errs = pick(openErr(ps), 3, new Set());
  return [...errs, ...pick(openOwn(ps).filter((p) => p.seen), 2, new Set(errs.map((p) => p.id)))];
}

/** The next sentence to practise: least recently asked, then course order, then most often wrong. */
export function pickQuiz(pool: Phrase[], steps: Step[], skipId?: string): Phrase | undefined {
  const pos = (p: Phrase) => { const i = p.stepId ? steps.findIndex((x) => x.id === p.stepId) : -1; return i < 0 ? 99 : i; };
  const order = (a: Phrase, b: Phrase) => (a.quizAt || 0) - (b.quizAt || 0) || pos(a) - pos(b) || errCount(b) - errCount(a);
  return pool.filter((p) => p.id !== skipId).sort(order)[0] || pool[0];
}

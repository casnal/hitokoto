// Pure views onto the data: no storage, no React.
import type { Episode, Heard, Level, Phrase, Step } from "./types";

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

/* ---------- pronunciation: was each word heard as intended? ---------- */
const plain = (w: string) => w.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9']/g, "");
export const wordsOf = (s: string) => s.split(/\s+/).map(plain).filter(Boolean);
export interface WordMatch { words: { w: string; ok: boolean }[]; hit: number; total: number; misses: { want: string; got: string }[] }
/**
 * Compare a target sentence with what the recogniser heard, word by word. Words are aligned in order (longest common
 * subsequence), so one misheard word does not mark the rest wrong. `misses` pairs each missed word with what was heard in its place.
 */
export function matchWords(target: string, heard: string): WordMatch {
  const shown = target.split(/\s+/).filter((w) => plain(w)), t = shown.map(plain), h = wordsOf(heard);
  const lcs = Array.from({ length: t.length + 1 }, () => new Array<number>(h.length + 1).fill(0));
  for (let i = t.length - 1; i >= 0; i--) for (let j = h.length - 1; j >= 0; j--) lcs[i][j] = t[i] === h[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const words: { w: string; ok: boolean }[] = [], misses: { want: string; got: string }[] = [];
  let i = 0, j = 0, gapT: string[] = [], gapH: string[] = [];
  const flush = () => { gapT.forEach((want, k) => misses.push({ want, got: gapT.length === 1 ? gapH.join(" ") : gapH[k] || "" })); gapT = []; gapH = []; };
  while (i < t.length || j < h.length) {
    if (i < t.length && j < h.length && t[i] === h[j]) { flush(); words.push({ w: shown[i], ok: true }); i++; j++; }
    else if (j < h.length && (i === t.length || lcs[i][j + 1] >= lcs[i + 1][j])) { gapH.push(h[j]); j++; }
    else { words.push({ w: shown[i], ok: false }); gapT.push(t[i]); i++; }
  }
  flush();
  return { words, hit: words.filter((x) => x.ok).length, total: words.length, misses };
}
/** Share of spoken words that were heard as intended, over the given records; null when there are none. */
export function heardRate(list: Heard[]): number | null {
  const total = list.reduce((s, x) => s + x.total, 0);
  return total ? list.reduce((s, x) => s + x.hit, 0) / total : null;
}

/* ---------- progress ---------- */
export const isEnglish = (text: string) => !/[\u3040-\u30ff\u4e00-\u9faf]/.test(text);
export const countWords = (text: string) => (isEnglish(text) ? wordsOf(text).length : 0);
/** Is it time for the fixed-task check? `everyDays` 0 means never. The first one is offered after a few conversations. */
export function checkDue(lastAt: number | null, convs: number, everyDays: number, now = Date.now()): boolean {
  if (!everyDays) return false;
  return lastAt == null ? convs >= 3 : now - lastAt >= everyDays * 86400000;
}

/* ---------- stories ---------- */
/**
 * Stories to offer in a conversation: prepared ones whose tags suit it (any tag when `tags` is empty), told least
 * often and longest ago first. A story told in the last day is held back so the same one does not come up every time.
 */
export function pickEpisodes(eps: Episode[], tags: readonly string[], n: number, now = Date.now()): Episode[] {
  const suits = (e: Episode) => !tags.length || e.tags.some((t) => tags.includes(t));
  return eps.filter((e) => e.ready && suits(e) && !(e.toldAt && now - e.toldAt < 86400000))
    .sort((a, b) => a.told - b.told || (a.toldAt || 0) - (b.toldAt || 0) || a.at - b.at).slice(0, n);
}

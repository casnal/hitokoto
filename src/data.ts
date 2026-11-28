// Bringing stored or imported data of any known version to the current shape (see types.ts), and keeping it consistent.
// Pure functions: no DOM, no storage. Tested by test/data.test.ts.
import type { Store } from "./types";

type Any = any;
export const VERSION = 6;

export function emptyStore(): Store {
  return { v: VERSION, profile: { fields: {}, facts: [] }, stats: { days: [], convs: 0, recentScenes: [] }, level: { n: 2, up: 0 },
    usage: {}, phrases: {}, course: null, history: [], scenes: {}, people: {}, talks: {}, heard: {}, checks: {}, sounds: null, episodes: {}, transcripts: {} };
}

export const norm = (s: unknown) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const obj = (x: Any): Any => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const arr = (x: Any): Any[] => (Array.isArray(x) ? x : []);
const str = (x: Any): string => (x == null ? "" : String(x));
const num = (x: Any, d = 0): number => (Number.isFinite(Number(x)) ? Number(x) : d);

/** Bring stored or imported data of any known version to the current shape. Never throws. */
export function migrate(raw: unknown): Store {
  let d = obj(raw);
  if (!Object.keys(d).length) return emptyStore();
  if (!d.v) d = v1to2(d);
  return repair(d);
}

// Version 1 had no version number: profile fields and learned facts shared one object, and sentences
// lived in two collections (`mistakes`, `bank`) that pointed at course steps by array position.
function v1to2(o: Any): Store {
  const out: Any = emptyStore();
  const oldProfile = obj(o.profile);
  for (const [k, v] of Object.entries(oldProfile)) if (k !== "learned" && typeof v === "string" && v.trim()) out.profile.fields[k] = v;
  arr(oldProfile.learned).forEach((t: Any, i: number) => { if (str(t).trim()) out.profile.facts.push({ id: "f" + i, text: str(t), src: "talk", at: 0 }); });

  const st = obj(o.stats);
  out.stats = { days: arr(st.days).map(str), convs: num(st.convs), recentScenes: arr(st.scenes).map(str).slice(-5) };
  if (o.level) out.level = { n: num(obj(o.level).n, 2), up: num(obj(o.level).up) };
  out.usage = obj(o.usage);

  const steps = arr(obj(o.course).steps).map((s: Any, i: number) => ({ id: str(s.id) || "s" + i, title: str(s.title), goal: str(s.goal), situation: str(s.situation), passed: !!s.passed, tries: num(s.tries) }));
  if (steps.length) out.course = { n: 1, made: num(obj(o.course).made), steps };

  for (const [id, s] of Object.entries<Any>(obj(o.scenes))) if (s && s.text) out.scenes[id] = { ...s, id };

  const byText = new Map<string, Any>();
  for (const [id, b] of Object.entries<Any>(obj(o.bank))) {
    if (!b || !b.correct) continue;
    const p: Any = { id, en: str(b.correct), ja: str(b.ja), src: b.scene ? "scene" : "course", seen: !!b.seen, ok: num(b.ok), mastered: !!b.mastered, quizAt: num(b.quizAt), tryAt: num(b.tryAt), at: num(b.at) };
    if (b.scene) p.sceneId = str(b.scene);
    else if (Number.isInteger(b.step) && steps[b.step]) p.stepId = steps[b.step].id;
    out.phrases[id] = p; byText.set(norm(p.en), p);
  }
  for (const [id, m] of Object.entries<Any>(obj(o.mistakes))) {
    if (!m || !m.correct) continue;
    const err = { said: str(m.said), reason: str(m.reason), cat: str(m.cat), count: Math.max(1, num(m.count, 1)), at: num(m.at), first: num(m.first) || num(m.at), context: str(m.scene) };
    const same = byText.get(norm(m.correct));
    if (same) {                                   // the same sentence was tracked twice: keep one record
      same.err = err; same.seen = true;
      if (!m.mastered) { same.mastered = false; same.ok = Math.min(same.ok, num(m.ok)); }
      same.quizAt = Math.max(same.quizAt, num(m.quizAt)); same.tryAt = Math.max(same.tryAt, num(m.tryAt));
    } else {
      const p = { id, en: str(m.correct), ja: str(m.ja), src: "mistake", err, seen: true, ok: num(m.ok), mastered: !!m.mastered, quizAt: num(m.quizAt), tryAt: num(m.tryAt), at: err.first };
      out.phrases[id] = p; byText.set(norm(p.en), p);
    }
  }

  // Every conversation used to save its partner, so the same character piled up. Keep one per name and role.
  const seen = new Map<string, Any>();
  Object.values<Any>(obj(o.people)).filter((x) => x && x.name).sort((a, b) => num(b.at) - num(a.at)).forEach((x) => {
    const key = str(x.name) + "|" + str(x.ja), first = seen.get(key);
    if (first) { first.meets += num(x.meets, 1); first.memory = [...arr(x.memory), ...first.memory].slice(-10); }
    else { const p = { id: str(x.id), name: str(x.name), ja: str(x.ja), memory: arr(x.memory).map(str), last: str(x.last), meets: num(x.meets, 1), at: num(x.at) }; seen.set(key, p); out.people[p.id] = p; }
  });
  return out;
}

/** Fill in anything missing and drop references to things that no longer exist. Safe to run any time. */
export function repair(input: unknown): Store {
  const d: Any = Object.assign(emptyStore(), obj(input));
  d.v = Math.max(VERSION, num(d.v, VERSION));   // versions 2 to 6 differ only in fields that are filled in below
  d.profile = { fields: obj(obj(d.profile).fields), facts: arr(obj(d.profile).facts).filter((f: Any) => f && str(f.text).trim()) };
  d.profile.facts.forEach((f: Any, i: number) => { if (!f.id) f.id = "f" + i; if (f.src !== "fix") f.src = "talk"; });
  d.stats = { days: arr(obj(d.stats).days).map(str), convs: num(obj(d.stats).convs), recentScenes: arr(obj(d.stats).recentScenes).map(str).slice(-5) };
  d.level = { n: Math.min(5, Math.max(1, Math.round(num(obj(d.level).n, 2)))), up: num(obj(d.level).up) };
  d.usage = obj(d.usage); d.scenes = obj(d.scenes); d.people = obj(d.people); d.phrases = obj(d.phrases);
  // version 6: full conversation records (kept only when the learner turns them on)
  d.transcripts = obj(d.transcripts);
  // version 5: stories the learner prepared
  d.episodes = obj(d.episodes);
  // version 4: conversation logs, heard attempts and check results start empty
  d.talks = obj(d.talks); d.heard = obj(d.heard); d.checks = obj(d.checks);
  d.sounds = d.sounds && arr(d.sounds.sounds).length ? d.sounds : null;
  // version 3: courses are numbered, and finished ones are kept in `history`
  if (d.course && !arr(d.course.steps).length) d.course = null;
  d.history = arr(d.history).filter((c: Any) => c && arr(c.steps).length);
  d.history.forEach((c: Any, i: number) => { c.n = num(c.n, i + 1); });
  if (d.course) d.course.n = num(d.course.n, d.history.length + 1);
  const stepIds = new Set<string>([...(d.course ? [d.course] : []), ...d.history].flatMap((c: Any) => c.steps.map((s: Any) => s.id)));
  for (const [id, p] of Object.entries<Any>(d.phrases)) {
    if (!p || !str(p.en).trim()) { delete d.phrases[id]; continue; }
    p.id = id;
    if (!["course", "scene", "episode", "mistake"].includes(p.src)) p.src = p.err ? "mistake" : "course";
    if (p.stepId && !stepIds.has(p.stepId)) delete p.stepId;
    if (p.sceneId && !d.scenes[p.sceneId]) delete p.sceneId;
    if (p.episodeId && !d.episodes[p.episodeId]) delete p.episodeId;
    if (p.src === "mistake" && !p.err) p.err = { said: "", reason: "", cat: "不自然な言い方", count: 1, at: num(p.at), first: num(p.at), context: "" };
    p.seen = !!p.seen || !!p.err; p.ok = num(p.ok); p.mastered = !!p.mastered; p.quizAt = num(p.quizAt); p.tryAt = num(p.tryAt); p.at = num(p.at);
  }
  return d;
}

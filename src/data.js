// The shape of everything this app stores, and how older shapes are brought up to date.
// Pure functions: no DOM, no localStorage. Tested by test/data.test.mjs.
//
// Store, version 2
//   v        2
//   profile  { fields: { [key]: text }, facts: [{ id, text, src: "talk" | "fix", at }] }
//   stats    { days: ["YYYY-MM-DD"], convs, recentScenes: [text] }
//   level    { n: 1..5, up }
//   usage    { [modelAlias]: { in, out } }
//   phrases  { [id]: Phrase }     every sentence the learner practises, one record each
//   course   null | { made, steps: [{ id, title, goal, situation, passed, tries, partner? }] }
//   scenes   { [id]: { id, kind, text, want, title, goal, situation, ready, tries, passed, at, partner? } }
//   people   { [id]: { id, name, ja, memory: [text], last, meets, at } }   partners to meet again
//
// Phrase
//   id, en, ja
//   src      "course" | "scene" | "mistake"      where it came from
//   stepId?  course step it belongs to (by id)   sceneId?  registered scene it belongs to
//   err?     { said, reason, cat, count, at, first, context }   present once it has been said wrongly
//   seen, ok, mastered, quizAt, tryAt, at        practice progress, kept in this one place

export const VERSION = 2;

export function emptyStore() {
  return { v: VERSION, profile: { fields: {}, facts: [] }, stats: { days: [], convs: 0, recentScenes: [] }, level: { n: 2, up: 0 },
    usage: {}, phrases: {}, course: null, scenes: {}, people: {} };
}

export const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (x == null ? "" : String(x));
const num = (x, d = 0) => (Number.isFinite(Number(x)) ? Number(x) : d);

/** Bring stored or imported data of any known version to the current shape. Never throws. */
export function migrate(raw) {
  let d = obj(raw);
  if (!Object.keys(d).length) return emptyStore();
  if (!d.v) d = v1to2(d);
  return repair(d);
}

// Version 1 had no version number: profile fields and learned facts shared one object, and sentences
// lived in two collections (`mistakes`, `bank`) that pointed at course steps by array position.
function v1to2(o) {
  const out = emptyStore();
  const oldProfile = obj(o.profile);
  for (const [k, v] of Object.entries(oldProfile)) if (k !== "learned" && typeof v === "string" && v.trim()) out.profile.fields[k] = v;
  arr(oldProfile.learned).forEach((t, i) => { if (str(t).trim()) out.profile.facts.push({ id: "f" + i, text: str(t), src: "talk", at: 0 }); });

  const st = obj(o.stats);
  out.stats = { days: arr(st.days).map(str), convs: num(st.convs), recentScenes: arr(st.scenes).map(str).slice(-5) };
  if (o.level) out.level = { n: num(obj(o.level).n, 2), up: num(obj(o.level).up) };
  out.usage = obj(o.usage);

  const steps = arr(obj(o.course).steps).map((s, i) => ({ id: str(s.id) || "s" + i, title: str(s.title), goal: str(s.goal), situation: str(s.situation), passed: !!s.passed, tries: num(s.tries) }));
  if (steps.length) out.course = { made: num(obj(o.course).made), steps };

  for (const [id, s] of Object.entries(obj(o.scenes))) if (s && s.text) out.scenes[id] = { ...s, id };

  const byText = new Map();
  for (const [id, b] of Object.entries(obj(o.bank))) {
    if (!b || !b.correct) continue;
    const p = { id, en: str(b.correct), ja: str(b.ja), src: b.scene ? "scene" : "course", seen: !!b.seen, ok: num(b.ok), mastered: !!b.mastered, quizAt: num(b.quizAt), tryAt: num(b.tryAt), at: num(b.at) };
    if (b.scene) p.sceneId = str(b.scene);
    else if (Number.isInteger(b.step) && steps[b.step]) p.stepId = steps[b.step].id;
    out.phrases[id] = p; byText.set(norm(p.en), p);
  }
  for (const [id, m] of Object.entries(obj(o.mistakes))) {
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
  const seen = new Map();
  Object.values(obj(o.people)).filter((x) => x && x.name).sort((a, b) => num(b.at) - num(a.at)).forEach((x) => {
    const key = str(x.name) + "|" + str(x.ja), first = seen.get(key);
    if (first) { first.meets += num(x.meets, 1); first.memory = [...arr(x.memory), ...first.memory].slice(-10); }
    else { const p = { id: str(x.id), name: str(x.name), ja: str(x.ja), memory: arr(x.memory).map(str), last: str(x.last), meets: num(x.meets, 1), at: num(x.at) }; seen.set(key, p); out.people[p.id] = p; }
  });
  return out;
}

/** Fill in anything missing and drop references to things that no longer exist. Safe to run any time. */
export function repair(input) {
  const d = Object.assign(emptyStore(), obj(input));
  d.v = Math.max(VERSION, num(d.v, VERSION));
  d.profile = { fields: obj(obj(d.profile).fields), facts: arr(obj(d.profile).facts).filter((f) => f && str(f.text).trim()) };
  d.profile.facts.forEach((f, i) => { if (!f.id) f.id = "f" + i; if (f.src !== "fix") f.src = "talk"; });
  d.stats = { days: arr(obj(d.stats).days).map(str), convs: num(obj(d.stats).convs), recentScenes: arr(obj(d.stats).recentScenes).map(str).slice(-5) };
  d.level = { n: Math.min(5, Math.max(1, Math.round(num(obj(d.level).n, 2)))), up: num(obj(d.level).up) };
  d.usage = obj(d.usage); d.scenes = obj(d.scenes); d.people = obj(d.people); d.phrases = obj(d.phrases);
  if (d.course && !arr(d.course.steps).length) d.course = null;
  const stepIds = new Set(d.course ? d.course.steps.map((s) => s.id) : []);
  for (const [id, p] of Object.entries(d.phrases)) {
    if (!p || !str(p.en).trim()) { delete d.phrases[id]; continue; }
    p.id = id;
    if (!["course", "scene", "mistake"].includes(p.src)) p.src = p.err ? "mistake" : "course";
    if (p.stepId && !stepIds.has(p.stepId)) delete p.stepId;
    if (p.sceneId && !d.scenes[p.sceneId]) delete p.sceneId;
    if (p.src === "mistake" && !p.err) p.err = { said: "", reason: "", cat: "不自然な言い方", count: 1, at: num(p.at), first: num(p.at), context: "" };
    p.seen = !!p.seen || !!p.err; p.ok = num(p.ok); p.mastered = !!p.mastered; p.quizAt = num(p.quizAt); p.tryAt = num(p.tryAt); p.at = num(p.at);
  }
  return d;
}

/** Remove a registered scene. Sentences already practised stay as the learner's own; the rest go with it. */
export function removeScene(d, sceneId) {
  for (const [id, p] of Object.entries(d.phrases)) {
    if (p.sceneId !== sceneId) continue;
    if (p.seen || p.mastered || p.err) delete p.sceneId; else delete d.phrases[id];
  }
  delete d.scenes[sceneId];
}

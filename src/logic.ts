// What the app does: conversations, reviews, the course, registered scenes, practice, backup.
// Every change to the learner's data is a database transaction; the screens follow through live queries.
import { askJSON, CATS, ChatSchema, FixSchema, MODELS, PingSchema, PlanSchema, QuizSchema, ReviewSchema, ScenePrepSchema, type AskOpts, type ModelKey, type ReviewReply } from "./ai";
import { START_LINE } from "./content";
import { migrate, norm, VERSION } from "./data";
import { db, kvGet, kvSet, kvUpdate, readAll, replaceAll } from "./db";
import { chatRules, fixSystem, fixUser, planNextRules, planNextUser, planSystem, planUser, profileLines, quizSystem, quizUser, reviewSystem, reviewUser, scenePrepSystem, scenePrepUser, type TalkOpts } from "./prompts";
import { dayStr, errCount, levelOf, nextLevel, openErr, openOwn, pickQuiz, pickTargets, practised, withToday } from "./select";
import { hush, micStop, say } from "./speech";
import { clip, emit, K, key, lsDel, lsGet, lsSet, settings, ui, type ReviewResult, type Talk } from "./state";
import type { Phrase, Profile, Scene, Usage } from "./types";
import type { z } from "zod";

/* ---------- AI ---------- */
function addUsage(model: string, inTok: number, outTok: number) {
  void kvUpdate("usage", (u: Usage) => { const x = u[model] || (u[model] = { in: 0, out: 0 }); x.in += inTok; x.out += outTok; });
}
function ai<T extends z.ZodType>(opts: Omit<AskOpts<T>, "apiKey" | "onUsage">) { return askJSON({ apiKey: key.value, onUsage: addUsage, ...opts }); }
export function errCopy(e: unknown): string {
  const x = e as { code?: string; detail?: string } | null;
  switch (x && x.code) {
    case "no_key": return "APIキーがまだ設定されていません。「設定」で入力してください。";
    case "auth": return "APIキーが正しくないようです。「設定」でキーを確かめてください。";
    case "permission": return "このAPIキーでは利用が許可されていません。Consoleでキーの設定を確かめてください。";
    case "rate": return "少し混み合っています。30秒ほど待ってから、もう一度ためしてください。";
    case "network": return "インターネットにつながりませんでした。電波を確かめて、もう一度ためしてください。";
    case "server": return "Claude側が一時的に混み合っています。少し待ってから、もう一度ためしてください。";
    case "refusal": return "AIがこの内容には返事できませんでした。言い方を変えて、もう一度ためしてください。";
    case "truncated": return "返事が長くなりすぎて途中で切れました。もう一度ためしてください。";
    case "bad_request": return "リクエストが受け付けられませんでした（残高不足のときもここに出ます）。詳細：" + clip(x!.detail, 160);
    case "api": return "エラーが返ってきました。詳細：" + clip(x!.detail, 160);
    default: return "返事をうまく受け取れませんでした。もう一度ためしてください。";
  }
}
const stamp = () => Date.now().toString(36);
const markDay = () => kvUpdate("stats", (s) => { s.days = withToday(s.days); });
function addFactTo(p: Profile, textIn: string, src: "talk" | "fix") {
  const text = clip(textIn, 120).trim();
  if (!text || p.facts.some((f) => f.text === text)) return;
  p.facts = [...p.facts, { id: "f" + stamp(), text, src, at: Date.now() }].slice(-60);
}

/* ---------- profile ---------- */
export const saveProfileFields = (fields: Record<string, string>) => kvUpdate("profile", (p) => { p.fields = fields; });
export const removeFact = (id: string) => kvUpdate("profile", (p) => { p.facts = p.facts.filter((f) => f.id !== id); });
export const addReviewFact = (text: string) => kvUpdate("profile", (p) => addFactTo(p, text, "talk"));

/* ---------- conversation ---------- */
type SavedTalk = Pick<Talk, "cat" | "kind" | "stepId" | "sceneId" | "personId" | "partner" | "hintCount" | "system" | "msgs" | "items" | "targets" | "scene" | "goal" | "done">;
export const savedTalk = (): SavedTalk | null => { const t = lsGet<SavedTalk>(K.talk); return t && Array.isArray(t.items) && t.items.some((i) => i.who === "me") ? t : null; };
function persistTalk() {
  const t = ui.talk; if (!t || t.phase !== "chat") return;
  const s: SavedTalk = { cat: t.cat, kind: t.kind, stepId: t.stepId, sceneId: t.sceneId, personId: t.personId, partner: t.partner, hintCount: t.hintCount,
    system: t.system, msgs: t.msgs, items: t.items, targets: t.targets, scene: t.scene, goal: t.goal, done: t.done };
  lsSet(K.talk, s);
}
export function discardSavedTalk() { lsDel(K.talk); emit(); }

const blankTalk = { phase: "chat" as const, busy: false, err: "", draft: "", hintsOpen: false, review: null };
let starting = false;
export async function startTalk(opts: TalkOpts) {
  if (starting) return;
  starting = true;
  try {
    const [phrases, profile, stats, level] = await Promise.all([db.phrases.toArray(), kvGet("profile"), kvGet("stats"), kvGet("level")]);
    const targets = pickTargets(phrases, { stepId: opts.step && opts.step.id, sceneId: opts.scene && opts.scene.id });
    await db.phrases.where("id").anyOf(targets.map((p) => p.id)).modify({ tryAt: Date.now() });
    lsDel(K.talk);
    const fixed = opts.step || opts.scene;
    ui.talk = { ...blankTalk, cat: opts.cat ? opts.cat.id : "", kind: opts.step ? "step" : opts.scene ? "scene" : opts.person ? "person" : "free",
      stepId: opts.step ? opts.step.id : "", sceneId: opts.scene ? opts.scene.id : "", personId: opts.person ? opts.person.id : "",
      partner: opts.person ? { name: opts.person.name, ja: opts.person.ja } : (fixed && fixed.partner) || null, hintCount: 0,
      system: chatRules({ profile, recentScenes: stats.recentScenes, level: levelOf(level) }, opts, targets),
      msgs: [{ role: "user", content: START_LINE }], items: [], targets: targets.map((m) => m.id), scene: "", goal: "", done: false };
    emit(); window.scrollTo({ top: 0 });
  } finally { starting = false; }
  void ask();
}
export function resumeTalk(t: SavedTalk) {
  ui.talk = { ...blankTalk, ...t, kind: t.kind || "free", stepId: t.stepId || "", sceneId: t.sceneId || "", personId: t.personId || "", partner: t.partner || null,
    hintCount: t.hintCount || 0, targets: t.targets || [], scene: t.scene || "", goal: t.goal || "", done: !!t.done };
  emit();
}
export function leaveTalk() { hush(); if (ui.talk && ui.talk.ctl) ui.talk.ctl.abort(); lsDel(K.talk); ui.talk = null; emit(); }
export function openHints() { const t = ui.talk; if (!t) return; t.hintsOpen = true; t.hintCount += 1; persistTalk(); emit(); }
export const scrollEnd = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }));

export async function ask() {
  const t = ui.talk; if (!t || t.busy) return;
  t.busy = true; t.err = ""; emit();
  const ctl = new AbortController(); t.ctl = ctl;
  try {
    const { data, content } = await ai({ model: settings.chatModel, system: t.system, messages: t.msgs, schema: ChatSchema, effort: "low", maxTokens: 4000, signal: ctl.signal });
    if (ui.talk !== t) return;
    if (!data.reply_en || !data.reply_en.trim()) throw { code: "bad_output" };
    t.msgs.push({ role: "assistant", content });
    if (!t.scene && data.scene_ja) {
      t.scene = clip(data.scene_ja, 200); t.goal = clip(data.goal_ja, 60);
      if (!t.partner && data.partner_name) t.partner = { name: clip(data.partner_name, 40), ja: clip(data.partner_ja, 60) };
      const scene = t.scene;
      void kvUpdate("stats", (s) => { s.recentScenes = [...s.recentScenes, scene].slice(-5); });
    }
    if (data.goal_done) t.done = true;
    const en = clip(data.reply_en, 400);
    t.items.push({ who: "ai", en, ja: clip(data.reply_ja, 400),
      hints: (data.hints || []).slice(0, 3).map((h) => ({ en: clip(h.en, 200), ja: clip(h.ja, 200) })).filter((h) => h.en), showJa: settings.showJa });
    t.busy = false; t.hintsOpen = false;
    persistTalk(); emit();
    if (settings.autoplay) say(en);
    scrollEnd();
  } catch (e) {
    if (ui.talk !== t) return;
    t.busy = false;
    if ((e as { code?: string }).code === "cancelled") { emit(); return; }
    const last = t.msgs[t.msgs.length - 1];           // take the unanswered line back so it can be sent again
    if (t.msgs.length > 1 && last.role === "user") {
      t.msgs.pop();
      const it = t.items[t.items.length - 1];
      if (it && it.who === "me") { t.items.pop(); t.draft = it.text || ""; }
    }
    t.err = errCopy(e);
    emit();
  }
}
export function send(text: string) {
  const t = ui.talk;
  text = clip((text || "").trim(), 600);
  if (!text || !t || t.busy || t.phase !== "chat") return;
  micStop();
  if (!t.items.length) { t.draft = text; void ask(); return; }     // the opening line failed earlier: fetch it first
  t.msgs.push({ role: "user", content: text });
  t.items.push({ who: "me", text });
  t.draft = "";
  void markDay();
  void ask(); scrollEnd();
}

/* ---------- after the conversation: one review, written to the database in one transaction ---------- */
export async function finishTalk() {
  const t = ui.talk;
  if (!t || t.busy || !t.items.some((i) => i.who === "me")) return;
  micStop(); if (t.ctl) t.ctl.abort();
  t.phase = "reviewing"; t.err = ""; emit();
  try {
    const targets = (await db.phrases.bulkGet(t.targets)).filter((p): p is Phrase => !!p);
    const lines = t.items.map((i) => (i.who === "ai" ? "P: " + i.en : "L: " + i.text)).join("\n");
    const { data } = await ai({ model: settings.reviewModel, system: reviewSystem, messages: [{ role: "user", content: reviewUser(t.scene, profileLines(await kvGet("profile")), lines, targets) }],
      schema: ReviewSchema, effort: "medium", maxTokens: 16000 });
    if (ui.talk !== t) return;
    t.review = await applyReview(t, data);
    t.phase = "review";
    lsDel(K.talk);
    emit(); window.scrollTo({ top: 0 });
  } catch (e) {
    if (ui.talk !== t) return;
    t.phase = "chat"; t.err = "ふり返りを作れませんでした。" + errCopy(e);
    emit();
  }
}
function applyReview(t: Talk, data: ReviewReply): Promise<ReviewResult> {
  return db.transaction("rw", db.phrases, db.scenes, db.people, db.kv, async () => {
    const now = Date.now();
    const phrases = await db.phrases.toArray(), byId = new Map(phrases.map((p) => [p.id, p])), changed = new Map<string, Phrase>();
    const profile = await kvGet("profile"), have = new Set(profile.facts.map((f) => f.text));
    const out: ReviewResult = { summary: clip(data.summary_ja, 200), ids: [], retries: [],
      good: (data.good_ja || []).slice(0, 2).map((g) => clip(g, 120)).filter(Boolean),
      facts: (data.new_facts_ja || []).slice(0, 3).map((f) => clip(f, 120).trim()).filter((f) => f && !have.has(f)) };

    // mistakes: one record per sentence, whatever its origin
    (data.mistakes || []).slice(0, 8).forEach((x, i) => {
      const correct = clip(x.correct, 200).trim(); if (!correct) return;
      const cat = (CATS as readonly string[]).includes(x.category) ? x.category : "不自然な言い方";
      const err = { said: clip(x.said, 300), reason: clip(x.reason_ja, 120), cat, at: now, context: clip(t.scene, 120) };
      let m = phrases.find((o) => norm(o.en) === norm(correct));
      if (m) { m.err = { ...err, reason: err.reason || (m.err ? m.err.reason : ""), count: errCount(m) + 1, first: m.err ? m.err.first : now }; m.seen = true; m.ok = 0; m.mastered = false; }
      else {
        m = { id: "p" + now.toString(36) + "m" + i, en: correct, ja: clip(x.ja, 200), src: "mistake", err: { ...err, count: 1, first: now }, seen: true, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now };
        phrases.push(m); byId.set(m.id, m);
      }
      changed.set(m.id, m); out.ids.push(m.id);
    });
    // sentences the partner tried to draw out
    (data.retries || []).forEach((r) => {
      const m = byId.get(t.targets[Number(r.index)]); if (!m || out.ids.includes(m.id) || r.status === "not_used") return;
      m.seen = true;
      if (r.status === "ok") { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; }
      else { m.ok = 0; if (m.err) { m.err.count += 1; m.err.at = now; } }
      changed.set(m.id, m); out.retries.push({ id: m.id, ok: r.status === "ok" });
    });
    await db.phrases.bulkPut([...changed.values()]);

    // the course step or registered scene, if this was one; it keeps its own character
    const partner = t.partner && t.partner.name ? { name: t.partner.name, ja: t.partner.ja } : null;
    // (a step of a finished course can be talked through again, so look in the history too)
    const course = await kvGet("course"), history = await kvGet("history");
    const step = [...(course ? [course] : []), ...history].flatMap((c) => c.steps).find((x) => x.id === t.stepId);
    if (step) {
      step.tries = (step.tries || 0) + 1; if (t.done) step.passed = true;
      if (!step.partner && partner) step.partner = partner;
      await kvSet("course", course); await kvSet("history", history);
      const current = !!course && course.steps.includes(step);
      out.step = { title: step.title, passed: step.passed, courseDone: current && course.steps.every((x) => x.passed) };
      ui.plan.sel = null;
    }
    const mine = t.sceneId ? await db.scenes.get(t.sceneId) : undefined;
    if (mine) {
      mine.tries = (mine.tries || 0) + 1; if (t.done) mine.passed = true;
      if (!mine.partner && partner) mine.partner = partner;
      await db.scenes.put(mine);
      out.scene = { title: mine.title, passed: t.done };
    }
    // only a free conversation adds someone to meet again
    if (!step && !mine && partner) {
      const id = t.personId || "p" + now.toString(36), prev = await db.people.get(id);
      await db.people.put({ id, ...partner, memory: [...(prev ? prev.memory : []), ...(data.partner_memory_en || []).slice(0, 4).map((x) => clip(x, 160))].slice(-10),
        last: clip(data.recap_ja, 160), meets: (prev ? prev.meets : 0) + 1, at: now });
      const extra = (await db.people.toArray()).sort((a, b) => b.at - a.at).slice(12);
      await db.people.bulkDelete(extra.map((x) => x.id));
      out.person = id;
    }
    // next conversation's difficulty, and the tally
    const turns = t.items.filter((i) => i.who === "me").length, ms = data.mistakes || [];
    const lv = nextLevel(await kvGet("level"), turns, ms.length, ms.filter((x) => x.category === "言えなかった").length, t.hintCount || 0);
    await kvSet("level", lv.level);
    out.level = { from: lv.from, to: lv.to, almost: lv.almost };
    await kvUpdate("stats", (s) => { s.convs = (s.convs || 0) + 1; s.days = withToday(s.days); });
    return out;
  });
}
export function closeReview() { ui.talk = null; emit(); window.scrollTo({ top: 0 }); }

/* ---------- my own scenes: situations the learner registers ---------- */
export async function prepareScene(sc: Scene) {
  if (ui.scene.busyId) return;
  ui.scene.busyId = sc.id; ui.scene.err = ""; emit();
  try {
    const { data } = await ai({ model: settings.reviewModel, system: scenePrepSystem(sc), messages: [{ role: "user", content: scenePrepUser(sc, await kvGet("profile")) }], schema: ScenePrepSchema, effort: "medium", maxTokens: 8000 });
    await db.transaction("rw", db.phrases, db.scenes, async () => {
      const now = Date.now();
      await db.scenes.update(sc.id, { title: clip(data.title_ja, 40) || sc.title, goal: clip(data.goal_ja, 60), situation: clip(data.situation_en, 600), ready: true });
      await db.phrases.where("sceneId").equals(sc.id).filter((p) => !p.seen && !p.err).delete();     // a second preparation replaces what was not yet practised
      const have = new Set((await db.phrases.toArray()).map((p) => norm(p.en)));
      const fresh: Phrase[] = [];
      (data.sentences || []).slice(0, 6).forEach((x, i) => {
        const en = clip(x.en, 200).trim(); if (!en || have.has(norm(en))) return;
        have.add(norm(en));
        fresh.push({ id: "p" + now.toString(36) + "c" + i, en, ja: clip(x.ja, 200), src: "scene", sceneId: sc.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now });
      });
      await db.phrases.bulkAdd(fresh);
    });
    ui.scene.open = sc.id;
  } catch (e) { ui.scene.err = "場面を準備できませんでした。" + errCopy(e); }
  ui.scene.busyId = ""; emit();
}
export async function addScene(kind: "past" | "future", textIn: string, wantIn: string) {
  const text = clip(textIn.trim(), 800), want = clip(wantIn.trim(), 600);
  if (!text) { ui.scene.err = "どんな場面かを書いてください。"; emit(); return; }
  const sc: Scene = { id: "c" + stamp(), kind, text, want, title: clip(text, 14), goal: "", situation: "", ready: false, tries: 0, passed: false, at: Date.now() };
  await db.scenes.add(sc);
  ui.scene.adding = false; ui.scene.err = ""; emit();
  if (key.value) void prepareScene(sc);
}
/** Remove a scene. Sentences already practised stay as the learner's own; the rest go with it. */
export function deleteScene(id: string) {
  return db.transaction("rw", db.phrases, db.scenes, async () => {
    await db.phrases.where("sceneId").equals(id).filter((p) => !practised(p)).delete();
    await db.phrases.where("sceneId").equals(id).modify((p) => { delete p.sceneId; });
    await db.scenes.delete(id);
  });
}
export const deletePerson = (id: string) => db.people.delete(id);

/* ---------- correcting or dropping one prepared sentence ---------- */
export async function fixSentence(b: Phrase, noteIn: string) {
  const note = clip(noteIn.trim(), 300);
  if (!note || ui.fix.busy) return;
  ui.fix.busy = true; ui.fix.err = ""; emit();
  try {
    const { data } = await ai({ model: settings.reviewModel, effort: "low", maxTokens: 4000, schema: FixSchema, system: fixSystem, messages: [{ role: "user", content: fixUser(b, note, await kvGet("profile")) }] });
    const en = clip(data.en, 200).trim(); if (!en) throw { code: "bad_output" };
    await db.transaction("rw", db.phrases, db.kv, async () => {
      await db.phrases.update(b.id, { en, ja: clip(data.ja, 200), seen: false, ok: 0, mastered: false, quizAt: 0 });
      await kvUpdate("profile", (p) => addFactTo(p, data.fact_ja, "fix"));     // the reason is kept, so later generations respect it
    });
    ui.fix.id = "";
  } catch (e) { ui.fix.err = "直せませんでした。" + errCopy(e); }
  ui.fix.busy = false; emit();
}
export async function dropSentence(b: Phrase) {
  if (b.err) await db.phrases.where("id").equals(b.id).modify((p) => { p.src = "mistake"; delete p.stepId; delete p.sceneId; });   // a recorded mistake stays in the notebook
  else await db.phrases.delete(b.id);
  ui.fix.id = ""; emit();
}
export async function deleteMistake(m: Phrase) {
  if (m.src === "mistake") await db.phrases.delete(m.id);
  else await db.phrases.where("id").equals(m.id).modify((p) => { delete p.err; });   // a prepared sentence stays; only its mistake record goes
}

/* ---------- the personal plan: a course for this learner, and the sentences they will need ---------- */
/**
 * "first": no course yet.  "redo": replace the current course with another at the same number.
 * "next": the current course is finished; archive it and build the following one from how it went.
 */
export async function makePlan(mode: "first" | "redo" | "next") {
  if (ui.plan.busy) return;
  ui.plan.busy = true; ui.plan.err = ""; ui.plan.confirm = ""; emit();
  try {
    const [all, profile, course, history, level, scenes] = await Promise.all([db.phrases.toArray(), kvGet("profile"), kvGet("course"), kvGet("history"), kvGet("level"), db.scenes.toArray()]);
    const next = mode === "next" && !!course;
    const curIds = new Set(course ? course.steps.map((x) => x.id) : []);
    const current = all.filter((p) => p.src === "course" && p.stepId && curIds.has(p.stepId));    // sentences of the course being replaced
    const carried = next ? current.filter((p) => !p.mastered) : [];
    let system = planSystem, user = planUser(profile, next ? [] : current);
    if (next) {
      const cats = new Map<string, number>();
      all.forEach((p) => { if (p.err) cats.set(p.err.cat, (cats.get(p.err.cat) || 0) + p.err.count); });
      system += planNextRules;
      user += planNextUser({ n: course.n + 1, level: levelOf(level), before: [...history, course].flatMap((c) => c.steps.map((x) => x.title + "（" + x.goal + "）")),
        mistakeCats: [...cats.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3), scenes: scenes.map((x) => x.title + "：" + clip(x.text, 80)), carried });
    }
    const { data } = await ai({ model: settings.reviewModel, system, messages: [{ role: "user", content: user }], schema: PlanSchema, effort: "medium", maxTokens: 16000 });
    const now = Date.now();
    const steps = (data.course || []).slice(0, 12).map((c, i) => ({ id: "s" + now.toString(36) + i, title: clip(c.title_ja, 40), goal: clip(c.goal_ja, 60), situation: clip(c.situation_en, 500), passed: false, tries: 0 }));
    if (!steps.length) throw { code: "bad_output" };
    await db.transaction("rw", db.phrases, db.kv, async () => {
      const puts: Phrase[] = [], gone: string[] = [];
      const old = new Map(current.map((p) => [norm(p.en), p]));
      const taken = new Set(all.filter((p) => !old.has(norm(p.en))).map((p) => norm(p.en)));        // wording already used elsewhere
      if (next) {
        carried.forEach((p) => puts.push({ ...p, stepId: steps[0].id }));      // unfinished sentences come along, on the review step
        old.forEach((_p, k) => taken.add(k));                                  // mastered ones stay with the finished course
        old.clear();
      }
      (data.sentences || []).slice(0, 60).forEach((x, i) => {
        const en = clip(x.en, 200).trim(), k = norm(en); if (!en || taken.has(k)) return;
        taken.add(k);
        const step = steps[Math.min(steps.length - 1, Math.max(0, Math.round(Number(x.step) || 0)))], prev = old.get(k);
        if (prev) { puts.push({ ...prev, stepId: step.id, ja: clip(x.ja, 200) }); old.delete(k); }      // same wording: practice carries over
        else puts.push({ id: "p" + now.toString(36) + "k" + i, en, ja: clip(x.ja, 200), src: "course", stepId: step.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now });
      });
      // a redone course: sentences it no longer has are kept only if practised, without a step
      old.forEach((p) => { if (practised(p)) { const { stepId: _drop, ...rest } = p; puts.push(rest); } else gone.push(p.id); });
      await db.phrases.bulkDelete(gone);
      await db.phrases.bulkPut(puts);
      if (next) await kvSet("history", [...history, { ...course, doneAt: now }]);
      await kvSet("course", { n: next ? course.n + 1 : course ? course.n : history.length + 1, made: now, steps });
    });
    ui.plan.sel = null; ui.plan.open = false;
  } catch (e) { ui.plan.err = "作れませんでした。" + errCopy(e); }
  ui.plan.busy = false; emit();
}
/** Remove the current course. Finished courses stay in the history; practised sentences stay as the learner's own. */
export async function deleteCourse() {
  await db.transaction("rw", db.phrases, db.kv, async () => {
    const course = await kvGet("course"); if (!course) return;
    const ids = course.steps.map((x) => x.id);
    await db.phrases.where("stepId").anyOf(ids).filter((p) => !practised(p)).delete();
    await db.phrases.where("stepId").anyOf(ids).modify((p) => { delete p.stepId; });
    await kvSet("course", null);
  });
  ui.plan.sel = null; ui.plan.confirm = ""; emit();
}

/* ---------- say-it-again practice ---------- */
async function quizPool(): Promise<Phrase[]> { const ps = await db.phrases.toArray(); return ui.quizMode === "bank" ? openOwn(ps) : openErr(ps); }
let picking = false;
export async function nextQuiz(skipId?: string) {
  if (picking) return;                       // two callers at once would otherwise replace the card being answered
  picking = true;
  try {
    const course = await kvGet("course");
    const m = pickQuiz(await quizPool(), course ? course.steps : [], skipId);
    if (m && ui.quiz && ui.quiz.id === m.id && !ui.quiz.result && ui.quiz.learn === !m.seen) return;      // already on it: keep what was typed
    ui.quiz = m ? { id: m.id, learn: !m.seen, answer: "", result: null, busy: false, gaveUp: false, err: "" } : null;
    emit();
  } finally { picking = false; }
}
export function setQuizMode(mode: "mistake" | "bank") { micStop(); ui.quizMode = mode; ui.quiz = null; emit(); }
async function settleQuiz(m: Phrase, ok: boolean, note: string) {
  const okCount = ok ? (m.ok || 0) + 1 : 0;
  await db.phrases.update(m.id, { quizAt: Date.now(), ok: okCount, mastered: ok && okCount >= 2 ? true : m.mastered });
  await markDay();
  if (ui.quiz && ui.quiz.id === m.id) { ui.quiz.result = { ok, note }; ui.quiz.busy = false; }
  emit();
  if (!ok) say(m.en);
}
export async function giveUpQuiz() {
  const q = ui.quiz, m = q && (await db.phrases.get(q.id)); if (!q || !m) return;
  micStop(); q.gaveUp = true; await settleQuiz(m, false, "お手本を聞いて、まねして言ってみましょう。");
}
export async function markSeen(m: Phrase) {
  await db.phrases.update(m.id, { seen: true, quizAt: Date.now() });
  await markDay();
  await nextQuiz(m.id);
}
export const advanceQuiz = () => nextQuiz(ui.quiz ? ui.quiz.id : undefined);
export async function checkQuiz() {
  const q = ui.quiz, m = q && (await db.phrases.get(q.id)); if (!q || !m || q.busy) return;
  micStop();
  const ans = clip(q.answer.trim(), 300);
  if (!ans) return;
  q.answer = ans; q.err = "";
  if (norm(ans) === norm(m.en)) return settleQuiz(m, true, "お手本どおりに言えました。");
  q.busy = true; emit();
  try {
    const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 2000, schema: QuizSchema, system: quizSystem, messages: [{ role: "user", content: quizUser(m, ans) }] });
    if (ui.quiz !== q) return;
    await settleQuiz(m, !!data.ok, clip(data.note_ja, 120));
  } catch (e) {
    if (ui.quiz !== q) return;
    q.busy = false; q.err = errCopy(e); emit();
  }
}

/* ---------- settings: level, key, usage, backup ---------- */
export const setLevel = (n: number) => kvSet("level", { n: Math.min(5, Math.max(1, n)), up: 0 });
export const resetUsage = () => kvSet("usage", {});
export function usageUsd(usage: Usage) {
  let usd = 0;
  for (const [k, u] of Object.entries(usage)) { const m = MODELS[k as ModelKey]; if (m) usd += (u.in / 1e6) * m.inUsd + (u.out / 1e6) * m.outUsd; }
  return usd;
}
export async function testKey() {
  const s = ui.set; s.testing = true; s.keyMsg = ""; emit();
  try {
    await ai({ model: "haiku", effort: "low", maxTokens: 1000, schema: PingSchema, system: "This is a connection test from an app. Reply with ok set to true.", messages: [{ role: "user", content: "ping" }] });
    s.keyOk = true; s.keyMsg = "つながりました。会話を始められます。";
  } catch (e) { s.keyOk = false; s.keyMsg = errCopy(e); }
  s.testing = false; emit();
}
export async function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: "hitokoto", version: VERSION, exported: new Date().toISOString(), data: await readAll() }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "hitokoto-backup-" + dayStr() + ".json";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  ui.set.backupMsg = "バックアップを書き出しました。"; emit();
}
/** Restoring a backup replaces what is on this device. The file is checked and migrated first; nothing changes until the learner confirms. */
export async function importBackup(file: File) {
  try {
    const j = JSON.parse(await file.text()) as { app?: string; data?: unknown; exported?: string };
    if (!j || j.app !== "hitokoto" || !j.data || typeof j.data !== "object") throw new Error("format");
    const d = migrate(j.data);
    ui.set.pending = d;
    ui.set.backupMsg = "このバックアップ（" + clip(j.exported || "", 10) + "）には、文 " + Object.keys(d.phrases).length + " 件・会話 " + d.stats.convs + " 回の記録があります。";
  } catch { ui.set.pending = null; ui.set.backupMsg = "このファイルは読み込めませんでした。このアプリで書き出したバックアップを選んでください。"; }
  emit();
}
export async function applyImport() {
  const next = ui.set.pending; if (!next) return;
  await replaceAll(next);
  ui.set.pending = null; ui.set.backupMsg = "バックアップの内容に置きかえました。";
  lsDel(K.talk); ui.talk = null; ui.quiz = null;
  emit();
}

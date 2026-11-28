// What the app does: conversations, reviews, the course, registered scenes, practice, backup.
// Every change to the learner's data is a database transaction; the screens follow through live queries.
import { askJSON, CATS, ChatSchema, CheckSchema, EpisodeSchema, FixSchema, RetellSchema, SoundSchema, MODELS, PingSchema, PlanSchema, QuizSchema, ReviewSchema, ScenePrepSchema, type AskOpts, type ModelKey, type ReviewReply } from "./ai";
import { CHECK_TASKS, START_LINE, TAGS_FOR_CATEGORY } from "./content";
import { migrate, norm, VERSION } from "./data";
import { db, kvGet, kvSet, kvUpdate, readAll, replaceAll, undoRestore } from "./db";
import { chatRules, checkSystem, checkUser, episodeSystem, episodeUser, retellSystem, retellUser, soundSystem, soundUser, fixSystem, fixUser, planNextRules, planNextUser, planSystem, planUser, profileLines, quizSystem, quizUser, reviewSystem, reviewUser, scenePrepSystem, scenePrepUser, type TalkOpts } from "./prompts";
import { countWords, errCount, heardRate, isEnglish, levelOf, matchWords, nextLevel, openErr, openOwn, pickEpisodes, pickQuiz, pickTargets, practised, withToday } from "./select";
import { clip, emit, key, lsGet, lsSet, settings, ui } from "./state";
import type { Ctx, ReviewResult } from "./talk/machine";
import type { CheckAnswer, Episode, Phrase, Profile, Scene, Usage } from "./types";
import { toast } from "sonner";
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
export const addReviewFact = (text: string) => kvUpdate("profile", (p) => addFactTo(p, text, "talk")).then(() => { toast("プロフィールに追加しました。"); });

/* ---------- conversation: the pieces of work the conversation machine (talk/) starts ---------- */
/** Build the starting context of a conversation: who the partner is, what to draw out, and the instructions for Claude. */
export async function prepareTalk(opts: TalkOpts): Promise<Ctx> {
  const [phrases, profile, stats, level, episodes] = await Promise.all([db.phrases.toArray(), kvGet("profile"), kvGet("stats"), kvGet("level"), db.episodes.toArray()]);
  // stories to invite: two that suit a free conversation's kind, or one in a course step or registered scene, used only if it fits
  const stories = pickEpisodes(episodes, opts.cat ? TAGS_FOR_CATEGORY[opts.cat.id] || [] : [], opts.step || opts.scene ? 1 : 2);
  const targets = pickTargets(phrases, { stepId: opts.step && opts.step.id, sceneId: opts.scene && opts.scene.id });
  await db.phrases.where("id").anyOf(targets.map((p) => p.id)).modify({ tryAt: Date.now() });
  const fixed = opts.step || opts.scene;
  return { cat: opts.cat ? opts.cat.id : "", kind: opts.step ? "step" : opts.scene ? "scene" : opts.person ? "person" : "free",
    stepId: opts.step ? opts.step.id : "", sceneId: opts.scene ? opts.scene.id : "", personId: opts.person ? opts.person.id : "",
    partner: opts.person ? { name: opts.person.name, ja: opts.person.ja } : (fixed && fixed.partner) || null, hintCount: 0,
    system: chatRules({ profile, recentScenes: stats.recentScenes, level: levelOf(level) }, opts, targets, stories), episodes: stories.map((e) => e.id),
    msgs: [{ role: "user", content: START_LINE }], items: [], targets: targets.map((m) => m.id), scene: "", goal: "", done: false };
}
/** One turn of the partner. */
export const chatTurn = (ctx: Ctx, signal: AbortSignal) =>
  ai({ model: settings.chatModel, system: ctx.system, messages: ctx.msgs, schema: ChatSchema, effort: "low", maxTokens: 4000, signal });
export const noteScene = (scene: string) => kvUpdate("stats", (s) => { s.recentScenes = [...s.recentScenes, scene].slice(-5); });
export const noteActiveDay = () => markDay();

/* ---------- after the conversation: one review, written to the database in one transaction ---------- */
export async function reviewTalk(t: Ctx): Promise<ReviewResult> {
  const targets = (await db.phrases.bulkGet(t.targets)).filter((p): p is Phrase => !!p);
  const stories = (await db.episodes.bulkGet(t.episodes || [])).filter((e): e is Episode => !!e);
  const lines = t.items.map((i) => (i.who === "ai" ? "P: " + i.en : "L: " + i.text)).join("\n");
  const { data } = await ai({ model: settings.reviewModel, system: reviewSystem, messages: [{ role: "user", content: reviewUser(t.scene, profileLines(await kvGet("profile")), lines, targets, stories) }],
    schema: ReviewSchema, effort: "medium", maxTokens: 16000 });
  return applyReview(t, data, stories);
}
function applyReview(t: Ctx, data: ReviewReply, stories: Episode[]): Promise<ReviewResult> {
  return db.transaction("rw", [db.phrases, db.scenes, db.people, db.talks, db.episodes, db.transcripts, db.kv], async () => {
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
    // stories the partner invited: told in full counts as told
    const toldStories: { id: string; title: string; status: string }[] = [];
    for (const r of data.stories || []) {
      const e = stories[Number(r.index)]; if (!e || r.status === "not_told") continue;
      if (r.status === "told") await db.episodes.update(e.id, { told: e.told + 1, toldAt: now });
      toldStories.push({ id: e.id, title: e.title, status: r.status });
    }
    out.stories = toldStories;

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
    const before = await kvGet("level"), said = t.items.filter((i) => i.who === "me"), timed = said.filter((i) => i.ms);
    // what this conversation looked like, for the progress charts
    await db.talks.add({ id: "t" + now.toString(36), at: now, kind: t.kind, turns, words: said.reduce((n, i) => n + countWords(i.text || ""), 0),
      english: said.filter((i) => isEnglish(i.text || "")).length, mistakes: ms.length, hints: t.hintCount || 0,
      ms: timed.length ? Math.round(timed.reduce((n, i) => n + (i.ms || 0), 0) / timed.length) : 0, level: levelOf(before) });
    const lv = nextLevel(before, turns, ms.length, ms.filter((x) => x.category === "言えなかった").length, t.hintCount || 0);
    await kvSet("level", lv.level);
    out.level = { from: lv.from, to: lv.to, almost: lv.almost };
    await kvUpdate("stats", (s) => { s.convs = (s.convs || 0) + 1; s.days = withToday(s.days); });
    // the full record, only when the learner has turned it on
    if (settings.keepTranscripts) {
      await db.transcripts.add({ id: "r" + now.toString(36), at: now, kind: t.kind, scene: t.scene, goal: t.goal, partner: t.partner ? t.partner.name + "（" + t.partner.ja + "）" : "",
        level: levelOf(before), build: typeof __BUILD__ === "string" ? __BUILD__ : "dev", chatModel: MODELS[settings.chatModel].id, reviewModel: MODELS[settings.reviewModel].id,
        system: t.system, hintCount: t.hintCount || 0,
        lines: t.items.map((i) => (i.who === "ai" ? { who: "ai" as const, text: i.en || "", ja: i.ja } : { who: "me" as const, text: i.text || "", ms: i.ms })),
        review: { summary: out.summary, facts: out.facts,
          mistakes: ms.slice(0, 8).map((x) => ({ said: clip(x.said, 300), correct: clip(x.correct, 200), reason: clip(x.reason_ja, 120), cat: x.category })),
          retries: out.retries.map((r) => ({ en: (byId.get(r.id) || { en: "" }).en, status: r.ok ? "ok" : "again" })),
          stories: toldStories.map((x) => ({ title: x.title, status: x.status })) } });
      const old = await db.transcripts.orderBy("at").reverse().offset(KEEP_TRANSCRIPTS).primaryKeys();
      await db.transcripts.bulkDelete(old);
    }
    return out;
  });
}

const KEEP_TRANSCRIPTS = 200;
export const deleteTranscripts = () => db.transcripts.clear().then(() => { toast("会話の記録を消しました。"); });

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

/* ---------- stories: episodes the learner wants to be able to tell ---------- */
export async function addEpisode(textIn: string) {
  const text = clip(textIn.trim(), 1200);
  if (!text) { ui.episode.err = "どんな話かを書いてください。"; emit(); return; }
  const ep: Episode = { id: "e" + stamp(), text, title: clip(text, 14), tags: [], ready: false, level: 0, oneLine: { en: "", ja: "" }, keywords: [], questions: [], retells: 0, told: 0, at: Date.now() };
  await db.episodes.add(ep);
  ui.episode.adding = false; ui.episode.err = ""; emit();
  if (key.value) void prepareEpisode(ep);
}
/** Turn the Japanese text into an English story at the current level. A second preparation replaces sentences not yet practised. */
export async function prepareEpisode(ep: Episode) {
  if (ui.episode.busyId) return;
  ui.episode.busyId = ep.id; ui.episode.err = ""; emit();
  try {
    const level = levelOf(await kvGet("level"));
    const { data } = await ai({ model: settings.reviewModel, system: episodeSystem(level), messages: [{ role: "user", content: episodeUser(ep.text, await kvGet("profile")) }], schema: EpisodeSchema, effort: "medium", maxTokens: 8000 });
    const story = (data.story || []).slice(0, 6).map((x) => ({ en: clip(x.en, 240).trim(), ja: clip(x.ja, 240) })).filter((x) => x.en);
    if (!story.length) throw { code: "bad_output" };
    await db.transaction("rw", db.phrases, db.episodes, db.kv, async () => {
      const now = Date.now();
      await db.episodes.update(ep.id, { title: clip(data.title_ja, 40) || ep.title, tags: [...new Set(data.tags || [])].slice(0, 3), ready: true, level,
        oneLine: { en: clip(data.one_line.en, 240), ja: clip(data.one_line.ja, 240) },
        keywords: (data.keywords || []).slice(0, 6).map((k) => clip(k, 40)),
        questions: (data.questions || []).slice(0, 3).map((q) => ({ q: clip(q.q_en, 200), qJa: clip(q.q_ja, 200), a: clip(q.a_en, 200), aJa: clip(q.a_ja, 200) })) });
      await db.phrases.where("episodeId").equals(ep.id).filter((p) => !practised(p)).delete();
      const have = new Set((await db.phrases.toArray()).map((p) => norm(p.en)));
      const fresh: Phrase[] = [];
      story.forEach((x, i) => {
        if (have.has(norm(x.en))) return;
        have.add(norm(x.en));
        fresh.push({ id: "p" + now.toString(36) + "e" + i, en: x.en, ja: x.ja, src: "episode", episodeId: ep.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now + i });
      });
      await db.phrases.bulkAdd(fresh);
    });
    ui.episode.facts = { id: ep.id, list: (data.facts_ja || []).slice(0, 4).map((f) => clip(f, 120)).filter(Boolean) };
    ui.episode.open = ep.id;
  } catch (e) { ui.episode.err = "話を準備できませんでした。" + errCopy(e); }
  ui.episode.busyId = ""; emit();
}
/** Remove a story. Sentences already practised stay as the learner's own; the rest go with it. */
export function deleteEpisode(id: string) {
  return db.transaction("rw", db.phrases, db.episodes, async () => {
    await db.phrases.where("episodeId").equals(id).filter((p) => !practised(p)).delete();
    await db.phrases.where("episodeId").equals(id).modify((p) => { delete p.episodeId; });
    await db.episodes.delete(id);
  });
}
/** Judge a retelling: whether the story came across, whatever the wording. */
export async function judgeRetell(id: string, answer: string) {
  const story = (await db.phrases.where("episodeId").equals(id).toArray()).sort((a, b) => a.at - b.at).map((p) => p.en);
  const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 3000, schema: RetellSchema, system: retellSystem, messages: [{ role: "user", content: retellUser(story, answer) }] });
  await db.episodes.where("id").equals(id).modify((e) => { e.retells += 1; });
  await markDay();
  return { conveyed: !!data.conveyed, got: (data.got_ja || []).slice(0, 5).map((x) => clip(x, 80)), missing: (data.missing_ja || []).slice(0, 5).map((x) => clip(x, 80)), note: clip(data.note_ja, 120) };
}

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
  ui.plan.busy = true; ui.plan.err = ""; emit();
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
    toast(next ? "次のコースを作りました。" : "コースを作りました。");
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
  ui.plan.sel = null; emit();
  toast("コースを削除しました。");
}

/* ---------- say-it-again practice: the pieces of work the practice machine (quiz/) starts ---------- */
/** The next card for the given list, or null when there is nothing left to practise. */
export async function pickCard(mode: "mistake" | "bank", skipId?: string): Promise<{ id: string; learn: boolean } | null> {
  const [ps, course] = await Promise.all([db.phrases.toArray(), kvGet("course")]);
  const m = pickQuiz(mode === "bank" ? openOwn(ps) : openErr(ps), course ? course.steps : [], skipId);
  return m ? { id: m.id, learn: !m.seen } : null;
}
export async function markCardSeen(id: string) {
  await db.phrases.update(id, { seen: true, quizAt: Date.now() });
  await markDay();
}
/** Decide whether the answer is right (asking Claude unless it matches the model sentence), and record the result. */
export async function judgeCard(id: string, answer: string, gaveUp: boolean, spoken: boolean): Promise<{ ok: boolean; note: string; mastered: boolean; en: string }> {
  const m = await db.phrases.get(id);
  if (!m) throw { code: "bad_output" };
  if (spoken && !gaveUp) await recordHeard("sentence", m.en, answer, id);
  let ok = false, note = "お手本を聞いて、まねして言ってみましょう。";
  if (!gaveUp) {
    if (norm(answer) === norm(m.en)) { ok = true; note = "お手本どおりに言えました。"; }
    else {
      const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 2000, schema: QuizSchema, system: quizSystem, messages: [{ role: "user", content: quizUser(m, answer) }] });
      ok = !!data.ok; note = clip(data.note_ja, 120);
    }
  }
  const okCount = ok ? (m.ok || 0) + 1 : 0, mastered = ok && okCount >= 2 ? true : m.mastered;
  await db.phrases.update(id, { quizAt: Date.now(), ok: okCount, mastered });
  await markDay();
  return { ok, note, mastered, en: m.en };
}

/* ---------- pronunciation: how spoken words were heard ---------- */
/** Keep one spoken attempt at a known sentence or word, compared word by word with what was meant. */
export async function recordHeard(kind: "sentence" | "word", target: string, heard: string, phraseId?: string) {
  const m = matchWords(target, heard);
  if (!m.total) return m;
  await db.heard.add({ id: "h" + stamp() + Math.random().toString(36).slice(2, 5), at: Date.now(), kind, phraseId, target, heard: clip(heard, 300), total: m.total, hit: m.hit, misses: m.misses });
  return m;
}
/** Ask which sounds keep being misheard, from the pairs recorded so far. */
export async function analyseSounds() {
  if (ui.sounds.busy) return;
  ui.sounds.busy = true; ui.sounds.err = ""; emit();
  try {
    const pairs = (await db.heard.orderBy("at").reverse().limit(300).toArray()).flatMap((h) => h.misses).filter((p) => p.want).slice(0, 120);
    const { data } = await ai({ model: settings.reviewModel, effort: "medium", maxTokens: 8000, schema: SoundSchema, system: soundSystem, messages: [{ role: "user", content: soundUser(pairs) }] });
    await kvSet("sounds", { at: Date.now(), based: pairs.length, sounds: (data.sounds || []).slice(0, 3).map((x) => ({ label: clip(x.label_ja, 40), examples: (x.examples || []).slice(0, 4).map((e) => clip(e, 60)),
      tip: clip(x.tip_ja, 200), drill: (x.drill || []).slice(0, 3).map((d) => ({ en: clip(d.en, 120), ja: clip(d.ja, 120) })) })) });
  } catch (e) { ui.sounds.err = "分析できませんでした。" + errCopy(e); }
  ui.sounds.busy = false; emit();
}

/* ---------- the fixed-task check ---------- */
const score5 = (n: number) => Math.min(5, Math.max(0, Math.round(Number(n) || 0)));
/** Score a finished check and store the result. Returns its id. */
export async function scoreCheck(answers: CheckAnswer[]): Promise<string> {
  const { data } = await ai({ model: settings.reviewModel, effort: "medium", maxTokens: 8000, schema: CheckSchema, system: checkSystem, messages: [{ role: "user", content: checkUser(CHECK_TASKS, answers) }] });
  const now = Date.now(), id = "k" + now.toString(36);
  const timed = answers.filter((a) => a.text), recent = await db.heard.where("at").above(now - 30 * 86400000).toArray();
  await db.checks.add({ id, at: now, answers, convey: score5(data.convey), grammar: score5(data.grammar), vocab: score5(data.vocab), cefr: data.cefr,
    can: (data.can_ja || []).slice(0, 3).map((x) => clip(x, 80)), next: (data.next_ja || []).slice(0, 3).map((x) => clip(x, 80)), summary: clip(data.summary_ja, 240),
    notes: (data.notes_ja || []).slice(0, answers.length).map((x) => clip(x, 120)),
    words: answers.reduce((n, a) => n + countWords(a.text), 0), english: answers.filter((a) => a.text && isEnglish(a.text)).length,
    ms: timed.length ? Math.round(timed.reduce((n, a) => n + a.ms, 0) / timed.length) : 0, heardRate: heardRate(recent) });
  await markDay();
  return id;
}
export const deleteCheck = (id: string) => db.checks.delete(id);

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
/* ---------- data management: save, send, restore ---------- */
const LAST_SAVED = "hitokoto-last-backup";
/** When the data was last saved or sent from this device (kept on the device, not in the data). */
export const lastSaved = (): number | null => { const v = lsGet<number>(LAST_SAVED); return typeof v === "number" ? v : null; };
const noteSaved = () => lsSet(LAST_SAVED, Date.now());
/** Suggest saving when nothing has been saved yet, or the last save is 30 days old, and there is something to lose. */
export const saveDue = (last: number | null, hasData: boolean, now = Date.now()) => hasData && (last == null || now - last >= 30 * 86400000);
const stampName = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `hitokoto-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
async function backupJson(withTranscripts: boolean) {
  const data = await readAll();
  if (!withTranscripts) data.transcripts = {};
  return JSON.stringify({ app: "hitokoto", version: VERSION, exported: new Date().toISOString(), transcripts: withTranscripts, data }, null, 2);
}
/** Save the file to the device's downloads. */
export async function saveBackup(withTranscripts: boolean) {
  const blob = new Blob([await backupJson(withTranscripts)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = stampName() + ".json";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  noteSaved(); emit();
  toast("端末に保存しました。");
}
/**
 * Hand the same file to another app through the share sheet (Drive, Files, mail…). Android Chrome will not share a
 * .json file, so the same JSON goes as a .txt; restoring reads either.
 */
const shareFile = (text: string) => new File([text], stampName() + ".txt", { type: "text/plain" });
export const canShareBackup = () => typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [shareFile("{}")] });
export async function shareBackup(withTranscripts: boolean) {
  try {
    await navigator.share({ files: [shareFile(await backupJson(withTranscripts))], title: "ひとこと英会話のデータ" });
    noteSaved(); emit();
  } catch (e) {
    if ((e as { name?: string }).name === "AbortError") return;          // the learner closed the share sheet
    toast("共有できませんでした。「端末に保存」で保存してから、ファイルを送ってください。");
  }
}
export async function restorePrevious() {
  if (await undoRestore()) { ui.set.backupMsg = ""; emit(); toast("読み込む前の状態に戻しました。"); }
}
/** Restoring a backup replaces what is on this device. The file is checked and migrated first; nothing changes until the learner confirms. */
export async function importBackup(file: File) {
  try {
    const j = JSON.parse(await file.text()) as { app?: string; data?: unknown; exported?: string };
    if (!j || j.app !== "hitokoto" || !j.data || typeof j.data !== "object") throw new Error("format");
    const d = migrate(j.data);
    ui.set.pending = d;
    const at = j.exported ? new Date(j.exported) : null, when = at && !isNaN(at.getTime()) ? (at.getMonth() + 1) + "/" + at.getDate() + " " + String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0") + " に保存したファイル" : "このファイル";
    ui.set.backupMsg = when + "には、文 " + Object.keys(d.phrases).length + " 件・会話 " + d.stats.convs + " 回・会話の全文 " + Object.keys(d.transcripts).length + " 件の記録があります。";
  } catch { ui.set.pending = null; ui.set.backupMsg = "このファイルは読み込めませんでした。このアプリで保存・共有したファイルを選んでください。"; }
  emit();
}
export async function applyImport() {
  const next = ui.set.pending; if (!next) return;
  await replaceAll(next);
  ui.set.pending = null; ui.set.backupMsg = "";
  emit();
  toast("バックアップの内容に置きかえました。");
}

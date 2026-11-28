// What the app does: conversations, reviews, the course, registered scenes, practice, backup. No rendering here.
import { askJSON, CATS, ChatSchema, FixSchema, MODELS, PingSchema, PlanSchema, QuizSchema, ReviewSchema, ScenePrepSchema, type AskOpts, type ModelKey, type ReviewReply } from "./ai";
import { START_LINE } from "./content";
import { migrate, norm, removeScene, VERSION } from "./data";
import { replaceAll } from "./db";
import { chatRules, fixSystem, fixUser, planSystem, planUser, profileLines, quizSystem, quizUser, reviewSystem, reviewUser, scenePrepSystem, scenePrepUser, type TalkOpts } from "./prompts";
import { hush, micStop, say } from "./speech";
import {
  addFact, addUsage, allPhrases, clip, courseSteps, dayStr, emit, errCount, K, key, levelNow, lsDel, lsGet, lsSet, markDay, openErr, openOwn, ownPhrases,
  phraseById, save, setStore, settings, store, ui, updateLevel, type ReviewResult, type Talk,
} from "./state";
import type { Phrase, Scene } from "./types";
import type { z } from "zod";

/* ---------- AI ---------- */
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
const id36 = () => Date.now().toString(36);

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

const byOldestTry = (a: Phrase, b: Phrase) => (a.tryAt || 0) - (b.tryAt || 0) || errCount(b) - errCount(a);
/** What the partner should get the learner to say: sentences for this step or scene, plus ones they got wrong before. */
export function pickTargets({ step, scene }: TalkOpts): Phrase[] {
  const pick = (list: Phrase[], n: number, taken: Set<string>) => list.filter((p) => !taken.has(p.id)).sort(byOldestTry).slice(0, n);
  if (step || scene) {
    const own = pick(openOwn().filter((p) => (scene ? p.sceneId === scene.id : p.stepId === step!.id)), 4, new Set());
    return [...own, ...pick(openErr(), 1, new Set(own.map((p) => p.id)))];
  }
  const errs = pick(openErr(), 3, new Set());
  return [...errs, ...pick(openOwn().filter((p) => p.seen), 2, new Set(errs.map((p) => p.id)))];
}

const blankTalk = { phase: "chat" as const, busy: false, err: "", draft: "", hintsOpen: false, review: null };
export function startTalk(opts: TalkOpts) {
  const targets = pickTargets(opts), now = Date.now();
  targets.forEach((m) => { m.tryAt = now; });
  lsDel(K.talk);
  const fixed = opts.step || opts.scene;
  ui.talk = { ...blankTalk, cat: opts.cat ? opts.cat.id : "", kind: opts.step ? "step" : opts.scene ? "scene" : opts.person ? "person" : "free",
    stepId: opts.step ? opts.step.id : "", sceneId: opts.scene ? opts.scene.id : "", personId: opts.person ? opts.person.id : "",
    partner: opts.person ? { name: opts.person.name, ja: opts.person.ja } : (fixed && fixed.partner) || null, hintCount: 0,
    system: chatRules({ profile: store.profile, recentScenes: store.stats.recentScenes, level: levelNow() }, opts, targets),
    msgs: [{ role: "user", content: START_LINE }], items: [], targets: targets.map((m) => m.id), scene: "", goal: "", done: false };
  save(); window.scrollTo({ top: 0 });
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
      store.stats.recentScenes = [...store.stats.recentScenes, t.scene].slice(-5);
    }
    if (data.goal_done) t.done = true;
    const en = clip(data.reply_en, 400);
    t.items.push({ who: "ai", en, ja: clip(data.reply_ja, 400),
      hints: (data.hints || []).slice(0, 3).map((h) => ({ en: clip(h.en, 200), ja: clip(h.ja, 200) })).filter((h) => h.en), showJa: settings.showJa });
    t.busy = false; t.hintsOpen = false;
    persistTalk(); save();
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
  markDay(); save();
  void ask(); scrollEnd();
}

/* ---------- after the conversation: one review, saved to the notebook ---------- */
export async function finishTalk() {
  const t = ui.talk;
  if (!t || t.busy || !t.items.some((i) => i.who === "me")) return;
  micStop(); if (t.ctl) t.ctl.abort();
  t.phase = "reviewing"; t.err = ""; emit();
  const targets = t.targets.map(phraseById).filter((p): p is Phrase => !!p);
  const lines = t.items.map((i) => (i.who === "ai" ? "P: " + i.en : "L: " + i.text)).join("\n");
  try {
    const { data } = await ai({ model: settings.reviewModel, system: reviewSystem, messages: [{ role: "user", content: reviewUser(t.scene, profileLines(store.profile), lines, targets) }],
      schema: ReviewSchema, effort: "medium", maxTokens: 16000 });
    if (ui.talk !== t) return;
    t.review = applyReview(t, data, targets);
    t.phase = "review";
    store.stats.convs = (store.stats.convs || 0) + 1; markDay();
    lsDel(K.talk);
    save(); window.scrollTo({ top: 0 });
  } catch (e) {
    if (ui.talk !== t) return;
    t.phase = "chat"; t.err = "ふり返りを作れませんでした。" + errCopy(e);
    emit();
  }
}
function applyReview(t: Talk, data: ReviewReply, targets: Phrase[]): ReviewResult {
  const now = Date.now();
  const have = new Set(store.profile.facts.map((f) => f.text));
  const out: ReviewResult = { summary: clip(data.summary_ja, 200), ids: [], retries: [],
    good: (data.good_ja || []).slice(0, 2).map((g) => clip(g, 120)).filter(Boolean),
    facts: (data.new_facts_ja || []).slice(0, 3).map((f) => clip(f, 120).trim()).filter((f) => f && !have.has(f)) };
  const touched = new Set<string>();
  (data.mistakes || []).slice(0, 8).forEach((x, i) => {
    const correct = clip(x.correct, 200).trim(); if (!correct) return;
    const cat = (CATS as readonly string[]).includes(x.category) ? x.category : "不自然な言い方";
    const err = { said: clip(x.said, 300), reason: clip(x.reason_ja, 120), cat, at: now, context: clip(t.scene, 120) };
    let m = allPhrases().find((o) => norm(o.en) === norm(correct));     // one record per sentence, whatever its origin
    if (m) { m.err = { ...err, reason: err.reason || (m.err ? m.err.reason : ""), count: errCount(m) + 1, first: m.err ? m.err.first : now }; m.seen = true; m.ok = 0; m.mastered = false; }
    else {
      m = { id: "p" + now.toString(36) + "m" + i, en: correct, ja: clip(x.ja, 200), src: "mistake", err: { ...err, count: 1, first: now }, seen: true, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now };
      store.phrases[m.id] = m;
    }
    touched.add(m.id); out.ids.push(m.id);
  });
  (data.retries || []).forEach((r) => {
    const m = targets[Number(r.index)]; if (!m || touched.has(m.id)) return;
    if (r.status !== "not_used") m.seen = true;
    if (r.status === "ok") { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; out.retries.push({ id: m.id, ok: true }); }
    else if (r.status === "again") { m.ok = 0; if (m.err) { m.err.count += 1; m.err.at = now; } out.retries.push({ id: m.id, ok: false }); }
  });
  // the course step or registered scene, if this was one
  const step = courseSteps().find((x) => x.id === t.stepId);
  if (step) { step.tries = (step.tries || 0) + 1; if (t.done) step.passed = true; out.step = { title: step.title, passed: step.passed }; ui.plan.sel = null; }
  const mine = store.scenes[t.sceneId];
  if (mine) { mine.tries = (mine.tries || 0) + 1; if (t.done) mine.passed = true; out.scene = { title: mine.title, passed: t.done }; }
  // The partner. A course step or a registered scene keeps its own character; only free conversations add someone to meet again.
  const owner = step || mine;
  if (owner) { if (!owner.partner && t.partner && t.partner.name) owner.partner = { name: t.partner.name, ja: t.partner.ja }; }
  else if (t.partner && t.partner.name) {
    const id = t.personId || "p" + now.toString(36), prev = store.people[id];
    store.people[id] = { id, name: t.partner.name, ja: t.partner.ja, memory: [...(prev ? prev.memory : []), ...(data.partner_memory_en || []).slice(0, 4).map((x) => clip(x, 160))].slice(-10),
      last: clip(data.recap_ja, 160), meets: (prev ? prev.meets : 0) + 1, at: now };
    Object.values(store.people).sort((x, y) => y.at - x.at).slice(12).forEach((x) => { delete store.people[x.id]; });
    out.person = id;
  }
  // next conversation's difficulty
  const turns = t.items.filter((i) => i.who === "me").length, ms = data.mistakes || [];
  out.level = updateLevel(turns, ms.length, ms.filter((x) => x.category === "言えなかった").length, t.hintCount || 0);
  return out;
}
export function addReviewFact(text: string) { addFact(text, "talk"); save(); }
export function closeReview() { ui.talk = null; emit(); window.scrollTo({ top: 0 }); }

/* ---------- my own scenes: situations the learner registers ---------- */
export async function prepareScene(sc: Scene) {
  if (ui.scene.busyId) return;
  ui.scene.busyId = sc.id; ui.scene.err = ""; emit();
  try {
    const { data } = await ai({ model: settings.reviewModel, system: scenePrepSystem(sc), messages: [{ role: "user", content: scenePrepUser(sc, store.profile) }], schema: ScenePrepSchema, effort: "medium", maxTokens: 8000 });
    const now = Date.now();
    Object.assign(sc, { title: clip(data.title_ja, 40) || sc.title, goal: clip(data.goal_ja, 60), situation: clip(data.situation_en, 600), ready: true });
    allPhrases().filter((p) => p.sceneId === sc.id && !p.seen && !p.err).forEach((p) => { delete store.phrases[p.id]; });
    const have = new Set(allPhrases().map((p) => norm(p.en)));
    (data.sentences || []).slice(0, 6).forEach((x, i) => {
      const en = clip(x.en, 200).trim(); if (!en || have.has(norm(en))) return;
      have.add(norm(en));
      const id = "p" + now.toString(36) + "c" + i;
      store.phrases[id] = { id, en, ja: clip(x.ja, 200), src: "scene", sceneId: sc.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now };
    });
    ui.scene.open = sc.id;
  } catch (e) { ui.scene.err = "場面を準備できませんでした。" + errCopy(e); }
  ui.scene.busyId = ""; save();
}
export function addScene(kind: "past" | "future", textIn: string, wantIn: string) {
  const text = clip(textIn.trim(), 800), want = clip(wantIn.trim(), 600);
  if (!text) { ui.scene.err = "どんな場面かを書いてください。"; emit(); return; }
  const id = "c" + id36();
  const sc: Scene = { id, kind, text, want, title: clip(text, 14), goal: "", situation: "", ready: false, tries: 0, passed: false, at: Date.now() };
  store.scenes[id] = sc;
  ui.scene.adding = false; ui.scene.err = "";
  save();
  if (key.value) void prepareScene(sc);
}
export function deleteScene(id: string) { removeScene(store, id); save(); }

/* ---------- correcting or dropping one prepared sentence ---------- */
export async function fixSentence(b: Phrase, noteIn: string) {
  const note = clip(noteIn.trim(), 300);
  if (!note || ui.fix.busy) return;
  ui.fix.busy = true; ui.fix.err = ""; emit();
  try {
    const { data } = await ai({ model: settings.reviewModel, effort: "low", maxTokens: 4000, schema: FixSchema, system: fixSystem, messages: [{ role: "user", content: fixUser(b, note, store.profile) }] });
    const en = clip(data.en, 200).trim(); if (!en) throw { code: "bad_output" };
    Object.assign(b, { en, ja: clip(data.ja, 200), seen: false, ok: 0, mastered: false, quizAt: 0 });
    addFact(data.fact_ja, "fix");
    ui.fix.id = "";
  } catch (e) { ui.fix.err = "直せませんでした。" + errCopy(e); }
  ui.fix.busy = false; save();
}
export function dropSentence(b: Phrase) {
  if (b.err) { b.src = "mistake"; delete b.stepId; delete b.sceneId; } else delete store.phrases[b.id];   // a recorded mistake stays in the notebook
  ui.fix.id = ""; save();
}
export function deleteMistake(m: Phrase) {
  if (m.src === "mistake") delete store.phrases[m.id]; else delete m.err;   // a prepared sentence stays; only its mistake record goes
  save();
}

/* ---------- the personal plan: a course for this learner, and the sentences they will need ---------- */
export async function makePlan() {
  if (ui.plan.busy) return;
  ui.plan.busy = true; ui.plan.err = ""; emit();
  try {
    const existing = ownPhrases().filter((p) => p.src === "course");
    const { data } = await ai({ model: settings.reviewModel, system: planSystem, messages: [{ role: "user", content: planUser(store.profile, existing) }], schema: PlanSchema, effort: "medium", maxTokens: 16000 });
    const now = Date.now();
    const steps = (data.course || []).slice(0, 12).map((c, i) => ({ id: "s" + now.toString(36) + i, title: clip(c.title_ja, 40), goal: clip(c.goal_ja, 60), situation: clip(c.situation_en, 500), passed: false, tries: 0 }));
    if (!steps.length) throw { code: "bad_output" };
    // Course sentences are re-attached by wording, so practice already done carries over to the new course.
    const old = new Map(existing.map((p) => [norm(p.en), p]));
    const taken = new Set(allPhrases().filter((p) => p.src !== "course").map((p) => norm(p.en)));
    (data.sentences || []).slice(0, 60).forEach((x, i) => {
      const en = clip(x.en, 200).trim(), k = norm(en); if (!en || taken.has(k)) return;
      taken.add(k);
      const step = steps[Math.min(steps.length - 1, Math.max(0, Math.round(Number(x.step) || 0)))], prev = old.get(k);
      if (prev) { prev.stepId = step.id; prev.ja = clip(x.ja, 200); old.delete(k); }
      else { const id = "p" + now.toString(36) + "k" + i; store.phrases[id] = { id, en, ja: clip(x.ja, 200), src: "course", stepId: step.id, seen: false, ok: 0, mastered: false, quizAt: 0, tryAt: 0, at: now }; }
    });
    old.forEach((p) => { if (p.seen || p.mastered || p.err) delete p.stepId; else delete store.phrases[p.id]; });   // not in the new course: keep only what was practised
    store.course = { made: now, steps };
    ui.plan.sel = null;
  } catch (e) { ui.plan.err = "作れませんでした。" + errCopy(e); }
  ui.plan.busy = false; save();
}

/* ---------- say-it-again practice ---------- */
export const quizPool = () => (ui.quizMode === "bank" ? openOwn() : openErr());
export function nextQuiz(skipId?: string) {
  const steps = courseSteps();
  const pos = (p: Phrase) => { const i = p.stepId ? steps.findIndex((x) => x.id === p.stepId) : -1; return i < 0 ? 99 : i; };
  const order = (a: Phrase, b: Phrase) => (a.quizAt || 0) - (b.quizAt || 0) || pos(a) - pos(b) || errCount(b) - errCount(a);
  const m = quizPool().filter((p) => p.id !== skipId).sort(order)[0] || quizPool()[0];
  ui.quiz = m ? { id: m.id, answer: "", result: null, busy: false, gaveUp: false, err: "" } : null;
}
export function setQuizMode(mode: "mistake" | "bank") { micStop(); ui.quizMode = mode; ui.quiz = null; emit(); }
function settleQuiz(m: Phrase, ok: boolean, note: string) {
  m.quizAt = Date.now();
  if (ok) { m.ok = (m.ok || 0) + 1; if (m.ok >= 2) m.mastered = true; } else m.ok = 0;
  markDay();
  if (ui.quiz) { ui.quiz.result = { ok, note }; ui.quiz.busy = false; }
  save();
  if (!ok) say(m.en);
}
export function giveUpQuiz() { const q = ui.quiz, m = q && phraseById(q.id); if (!q || !m) return; micStop(); q.gaveUp = true; settleQuiz(m, false, "お手本を聞いて、まねして言ってみましょう。"); }
export function markSeen(m: Phrase) { m.seen = true; m.quizAt = Date.now(); markDay(); nextQuiz(m.id); save(); }
export function advanceQuiz() { nextQuiz(ui.quiz ? ui.quiz.id : undefined); emit(); }
export async function checkQuiz() {
  const q = ui.quiz, m = q && phraseById(q.id); if (!q || !m || q.busy) return;
  micStop();
  const ans = clip(q.answer.trim(), 300);
  if (!ans) return;
  q.answer = ans; q.err = "";
  if (norm(ans) === norm(m.en)) return settleQuiz(m, true, "お手本どおりに言えました。");
  q.busy = true; emit();
  try {
    const { data } = await ai({ model: settings.chatModel, effort: "low", maxTokens: 2000, schema: QuizSchema, system: quizSystem, messages: [{ role: "user", content: quizUser(m, ans) }] });
    if (ui.quiz !== q) return;
    settleQuiz(m, !!data.ok, clip(data.note_ja, 120));
  } catch (e) {
    if (ui.quiz !== q) return;
    q.busy = false; q.err = errCopy(e); emit();
  }
}

/* ---------- settings: key, usage, backup ---------- */
export function usageUsd() {
  let usd = 0;
  for (const [k, u] of Object.entries(store.usage)) { const m = MODELS[k as ModelKey]; if (m) usd += (u.in / 1e6) * m.inUsd + (u.out / 1e6) * m.outUsd; }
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
export function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: "hitokoto", version: VERSION, exported: new Date().toISOString(), data: store }, null, 2)], { type: "application/json" });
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
  await replaceAll(store, next);
  setStore(next);
  ui.set.pending = null; ui.set.backupMsg = "バックアップの内容に置きかえました。";
  lsDel(K.talk); ui.talk = null; ui.quiz = null;
  emit();
}

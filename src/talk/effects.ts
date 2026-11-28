// What the conversation's states do. Each piece of work starts when its state is entered and reports back with an
// event; results from work that is no longer current are dropped by the transition function, not here.
import { chatTurn, errCopy, noteActiveDay, noteScene, prepareTalk, reviewTalk } from "../logic";
import { createMachine, newRun } from "../machine";
import type { TalkOpts } from "../prompts";
import { hush, listen, micStop, quiet, say, synthOK } from "../speech";
import { emit, K, lsDel, lsGet, lsSet, settings } from "../state";
import { learnerSpoke, transition, type Ctx, type TalkEvent, type TalkState } from "./machine";

let request: AbortController | null = null;
let repliedAt = 0;   // when the partner last finished a line, to time the learner's answer
let speech = 0;      // which utterance is current, so the end of an interrupted one is not taken for the end of this one
const ctxOf = (s: TalkState): Ctx | null => (s.tag === "idle" ? null : s.ctx);
const scrollEnd = () => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }));

function effects(prev: TalkState, next: TalkState, e: TalkEvent, dispatch: (e: TalkEvent) => void) {
  // leaving: stop what the previous state was doing, unless it has just reported that it finished
  if (prev.tag === "waiting" && next.tag !== "waiting" && e.type !== "REPLY" && e.type !== "REPLY_FAILED" && request) request.abort();
  if (prev.tag === "listening" && next.tag !== "listening" && e.type !== "MIC_END") micStop();
  if (prev.tag === "speaking" && next.tag !== "speaking" && e.type !== "SPOKEN") quiet();
  if (e.type === "MIC_STOP") micStop();
  if (next.tag === "idle") hush();

  // entering: start the state's work
  if (next.tag === "waiting" && (prev.tag !== "waiting" || prev.run !== next.run)) {
    const run = next.run, ctl = new AbortController(); request = ctl;
    chatTurn(next.ctx, ctl.signal).then(
      ({ data, content }) => dispatch({ type: "REPLY", run, reply: data, content, speak: settings.autoplay && synthOK, showJa: settings.showJa }),
      (err) => dispatch({ type: "REPLY_FAILED", run, error: (err as { code?: string }).code === "cancelled" ? "" : errCopy(err) }));
  }
  if (next.tag === "speaking" && prev.tag !== "speaking") {
    const mine = ++speech, last = next.ctx.items[next.ctx.items.length - 1];
    say((last && last.en) || "", { onEnd: () => { if (mine === speech) dispatch({ type: "SPOKEN" }); } });
  }
  if (next.tag === "listening" && prev.tag !== "listening") {
    listen(next.lang, next.base, (text) => dispatch({ type: "MIC_TEXT", text }), (error) => dispatch({ type: "MIC_END", error }));
  }
  if (next.tag === "reviewing" && prev.tag !== "reviewing") {
    const run = next.run;
    reviewTalk(next.ctx).then(
      (result) => dispatch({ type: "REVIEW_OK", run, result }),
      (err) => dispatch({ type: "REVIEW_FAILED", run, error: "ふり返りを作れませんでした。" + errCopy(err) }));
  }

  if (e.type === "REPLY") repliedAt = Date.now();

  // records that follow from what just happened
  const before = ctxOf(prev), now = ctxOf(next);
  if (e.type === "REPLY" && before && now && !before.scene && now.scene) void noteScene(now.scene);
  if (e.type === "SEND" && before && now && now.items.length > before.items.length) void noteActiveDay();

  // a conversation in progress survives a reload once the learner has spoken; it is cleared when it ends
  if ((next.tag === "ready" || next.tag === "speaking") && learnerSpoke(next.ctx)) lsSet(K.talk, next.ctx);
  if (next.tag === "idle" || next.tag === "reviewed") lsDel(K.talk);

  if (e.type === "REPLY" || e.type === "SEND") scrollEnd();
  if (e.type === "START" || e.type === "REVIEW_OK" || (e.type === "LEAVE" && prev.tag === "reviewed")) window.scrollTo({ top: 0 });
}

export const talk = createMachine<TalkState, TalkEvent>({ tag: "idle" }, transition, effects);

/* ---------- entry points for the screens ---------- */
let starting = false;
export async function startTalk(opts: TalkOpts) {
  if (starting) return;
  starting = true;
  try { const ctx = await prepareTalk(opts); lsDel(K.talk); talk.dispatch({ type: "START", ctx, run: newRun() }); }
  finally { starting = false; }
}
export const savedTalk = (): Ctx | null => { const t = lsGet<Ctx>(K.talk); return t && Array.isArray(t.items) && Array.isArray(t.msgs) && learnerSpoke(t) ? t : null; };
export const resumeTalk = (ctx: Ctx) => talk.dispatch({ type: "RESUME", ctx: { ...ctx, hintCount: ctx.hintCount || 0, targets: ctx.targets || [] } });
export function discardSavedTalk() { lsDel(K.talk); emit(); }
export const send = (text: string) => talk.dispatch({ type: "SEND", text, run: newRun(), ms: repliedAt ? Date.now() - repliedAt : undefined });
export const retryOpening = () => talk.dispatch({ type: "RETRY", run: newRun() });
export const finishTalk = () => talk.dispatch({ type: "FINISH", run: newRun() });
export const leaveTalk = () => talk.dispatch({ type: "LEAVE" });
/** True while a conversation is under way (used to hold back app updates and keep the screen on). */
export const talkActive = () => { const t = talk.get().tag; return t !== "idle" && t !== "reviewed"; };

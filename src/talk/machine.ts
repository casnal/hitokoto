// The conversation as a state machine. This file is pure: states, events, and the transition between them.
// What each state *does* (calling Claude, listening, speaking, reviewing) is in talk/effects.ts.
import type { ChatReply } from "../ai";
import type { Lang } from "../speech";
import type { Partner } from "../types";

/** `ms` on a learner line is how long they took to answer. */
export interface TalkItem { who: "ai" | "me"; ms?: number; text?: string; en?: string; ja?: string; hints?: { en: string; ja: string }[]; showJa?: boolean }
export interface ReviewResult {
  summary: string; good: string[]; ids: string[]; retries: { id: string; ok: boolean }[]; facts: string[];
  step?: { title: string; passed: boolean; courseDone: boolean }; scene?: { title: string; passed: boolean }; person?: string;
  level?: { from: number; to: number; almost: boolean };
  stories?: { id: string; title: string; status: string }[];
}
/** Everything about one conversation that outlives a single state. Never mutated: transitions build a new one. */
export interface Ctx {
  cat: string; kind: "step" | "scene" | "person" | "free"; stepId: string; sceneId: string; personId: string; partner: Partner | null;
  system: string; msgs: { role: "user" | "assistant"; content: string | unknown[] }[]; items: TalkItem[]; targets: string[];
  scene: string; goal: string; done: boolean; hintCount: number;
  /** stories the partner was asked to invite */
  episodes?: string[];
}

export type TalkState =
  | { tag: "idle" }
  /** Waiting for the partner's line. `draft` is what goes back in the box if the request fails. */
  | { tag: "waiting"; ctx: Ctx; run: number; draft: string }
  /** The partner's line is being read aloud. The learner may already type, press the microphone or send. */
  | { tag: "speaking"; ctx: Ctx; draft: string; hints: boolean }
  /** The learner's turn. `error` is shown once (a failed request, a microphone problem). */
  | { tag: "ready"; ctx: Ctx; draft: string; hints: boolean; error: string }
  /** The microphone is open. `base` is what was in the box before; heard text is appended to it. */
  | { tag: "listening"; ctx: Ctx; draft: string; hints: boolean; lang: Lang; base: string }
  | { tag: "reviewing"; ctx: Ctx; run: number }
  | { tag: "reviewed"; ctx: Ctx; result: ReviewResult };

export type TalkEvent =
  | { type: "START"; ctx: Ctx; run: number }
  | { type: "RESUME"; ctx: Ctx }
  | { type: "REPLY"; run: number; reply: ChatReply; content: unknown[]; speak: boolean; showJa: boolean }
  | { type: "REPLY_FAILED"; run: number; error: string }
  | { type: "SPOKEN" }
  | { type: "DRAFT"; text: string }
  | { type: "HINTS" }
  | { type: "HINTS_CLOSE" }
  | { type: "SHOW_JA"; index: number }
  | { type: "MIC_START"; lang: Lang }
  | { type: "MIC_STOP" }
  | { type: "MIC_TEXT"; text: string }
  | { type: "MIC_END"; error: string }
  | { type: "SEND"; text: string; run: number; ms?: number }
  | { type: "RETRY"; run: number }
  | { type: "FINISH"; run: number }
  | { type: "REVIEW_OK"; run: number; result: ReviewResult }
  | { type: "REVIEW_FAILED"; run: number; error: string }
  | { type: "LEAVE" };

const clip = (s: unknown, n: number) => String(s == null ? "" : s).slice(0, n);
export const learnerSpoke = (ctx: Ctx) => ctx.items.some((i) => i.who === "me");
/** States in which it is the learner's turn (they can type, speak, send, ask for hints, finish). */
type Turn = Extract<TalkState, { tag: "ready" | "speaking" | "listening" }>;
const isTurn = (s: TalkState): s is Turn => s.tag === "ready" || s.tag === "speaking" || s.tag === "listening";
const ready = (ctx: Ctx, draft: string, hints: boolean, error = ""): TalkState => ({ tag: "ready", ctx, draft, hints, error });

function withReply(ctx: Ctx, reply: ChatReply, content: unknown[], showJa: boolean): Ctx {
  const first = !ctx.scene && !!reply.scene_ja;
  return { ...ctx,
    msgs: [...ctx.msgs, { role: "assistant", content }],
    scene: first ? clip(reply.scene_ja, 200) : ctx.scene, goal: first ? clip(reply.goal_ja, 60) : ctx.goal,
    partner: ctx.partner || (first && reply.partner_name ? { name: clip(reply.partner_name, 40), ja: clip(reply.partner_ja, 60) } : null),
    done: ctx.done || !!reply.goal_done,
    items: [...ctx.items, { who: "ai", en: clip(reply.reply_en, 400), ja: clip(reply.reply_ja, 400), showJa,
      hints: (reply.hints || []).slice(0, 3).map((h) => ({ en: clip(h.en, 200), ja: clip(h.ja, 200) })).filter((h) => h.en) }] };
}
/** Undo a line that got no answer, so it can be sent again. Returns the context without it, and the text. */
function takeBack(ctx: Ctx): { ctx: Ctx; text: string } {
  const last = ctx.msgs[ctx.msgs.length - 1], it = ctx.items[ctx.items.length - 1];
  if (ctx.msgs.length > 1 && last.role === "user" && it && it.who === "me") return { ctx: { ...ctx, msgs: ctx.msgs.slice(0, -1), items: ctx.items.slice(0, -1) }, text: it.text || "" };
  return { ctx, text: "" };
}

export function transition(s: TalkState, e: TalkEvent): TalkState {
  switch (e.type) {
    case "START": return s.tag === "idle" || s.tag === "reviewed" ? { tag: "waiting", ctx: e.ctx, run: e.run, draft: "" } : s;
    case "RESUME": return s.tag === "idle" ? ready(e.ctx, "", false) : s;

    case "REPLY": {
      if (s.tag !== "waiting" || s.run !== e.run) return s;                     // not waiting, or an answer to an older request
      if (!e.reply.reply_en || !e.reply.reply_en.trim()) return transition(s, { type: "REPLY_FAILED", run: e.run, error: "返事をうまく受け取れませんでした。もう一度ためしてください。" });
      const ctx = withReply(s.ctx, e.reply, e.content, e.showJa);
      return e.speak ? { tag: "speaking", ctx, draft: s.draft, hints: false } : ready(ctx, s.draft, false);
    }
    case "REPLY_FAILED": {
      if (s.tag !== "waiting" || s.run !== e.run) return s;
      const back = takeBack(s.ctx);
      return ready(back.ctx, back.text || s.draft, false, e.error);
    }
    case "SPOKEN": return s.tag === "speaking" ? ready(s.ctx, s.draft, s.hints) : s;

    case "DRAFT":
      if (s.tag === "ready") return { ...s, draft: e.text, error: "" };
      return s.tag === "speaking" ? { ...s, draft: e.text } : s;                // typing while the microphone is open is ignored
    case "HINTS": return isTurn(s) && !s.hints ? { ...s, hints: true, ctx: { ...s.ctx, hintCount: s.ctx.hintCount + 1 } } : s;
    case "HINTS_CLOSE": return isTurn(s) && s.hints ? { ...s, hints: false } : s;
    case "SHOW_JA": return isTurn(s) || s.tag === "waiting" ? { ...s, ctx: { ...s.ctx, items: s.ctx.items.map((it, i) => (i === e.index ? { ...it, showJa: true } : it)) } } : s;

    case "MIC_START": return s.tag === "ready" || s.tag === "speaking" ? { tag: "listening", ctx: s.ctx, draft: s.draft, hints: s.hints, lang: e.lang, base: s.draft } : s;
    case "MIC_STOP": return s;                                                 // a request to the recogniser; the state changes when it reports MIC_END
    case "MIC_TEXT": return s.tag === "listening" ? { ...s, draft: e.text } : s;
    case "MIC_END": return s.tag === "listening" ? ready(s.ctx, s.draft, s.hints, e.error) : s;

    case "SEND": {
      const text = clip(e.text.trim(), 600);
      if (!isTurn(s) || !text) return s;
      if (!s.ctx.items.length) return { tag: "waiting", ctx: s.ctx, run: e.run, draft: text };     // the opening line never arrived: fetch it first, keep the text
      return { tag: "waiting", run: e.run, draft: "", ctx: { ...s.ctx, msgs: [...s.ctx.msgs, { role: "user", content: text }], items: [...s.ctx.items, { who: "me", text, ms: e.ms }] } };
    }
    case "RETRY": return s.tag === "ready" && !s.ctx.items.length ? { tag: "waiting", ctx: s.ctx, run: e.run, draft: s.draft } : s;

    case "FINISH": return isTurn(s) && learnerSpoke(s.ctx) ? { tag: "reviewing", ctx: s.ctx, run: e.run } : s;
    case "REVIEW_OK": return s.tag === "reviewing" && s.run === e.run ? { tag: "reviewed", ctx: s.ctx, result: e.result } : s;
    case "REVIEW_FAILED": return s.tag === "reviewing" && s.run === e.run ? ready(s.ctx, "", false, e.error) : s;

    case "LEAVE": return s.tag === "idle" ? s : { tag: "idle" };
    default: { const never: never = e; return never; }
  }
}

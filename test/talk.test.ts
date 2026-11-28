import { describe, expect, test } from "vitest";
import { transition, type Ctx, type TalkEvent, type TalkState } from "../src/talk/machine";

const ctx0: Ctx = { cat: "work", kind: "free", stepId: "", sceneId: "", personId: "", partner: null, system: "rules", msgs: [{ role: "user", content: "(start)" }], items: [], targets: [], scene: "", goal: "", done: false, hintCount: 0 };
const reply = (en: string, done = false) => ({ scene_ja: "会議室です。", goal_ja: "自己紹介", partner_name: "Alex", partner_ja: "取引先", reply_en: en, reply_ja: "訳", hints: [{ en: "Yes.", ja: "はい" }], goal_done: done });
const run = (s: TalkState, ...events: TalkEvent[]) => events.reduce(transition, s);
const REPLY = (n: number, en = "Hi!", speak = false, done = false): TalkEvent => ({ type: "REPLY", run: n, reply: reply(en, done), content: [{ type: "text", text: en }], speak, showJa: false });
/** A conversation in which the partner has spoken once and it is the learner's turn. */
const turn = () => run({ tag: "idle" }, { type: "START", ctx: ctx0, run: 1 }, REPLY(1));

describe("starting", () => {
  test("START waits for the partner; the first reply sets the scene and gives the learner the turn", () => {
    const s = turn();
    expect(s.tag).toBe("ready");
    if (s.tag !== "ready") return;
    expect(s.ctx).toMatchObject({ scene: "会議室です。", goal: "自己紹介", partner: { name: "Alex", ja: "取引先" } });
    expect(s.ctx.items).toHaveLength(1);
    expect(s.ctx.msgs).toHaveLength(2);
  });
  test("START is ignored while a conversation is under way", () => {
    const s = turn();
    expect(transition(s, { type: "START", ctx: ctx0, run: 9 })).toBe(s);
  });
  test("a reply to an older request is ignored", () => {
    const waiting = transition({ tag: "idle" }, { type: "START", ctx: ctx0, run: 2 });
    expect(transition(waiting, REPLY(1))).toBe(waiting);
    expect(transition(waiting, { type: "REPLY_FAILED", run: 1, error: "x" })).toBe(waiting);
  });
  test("a reply after leaving is ignored", () => {
    const s = run({ tag: "idle" }, { type: "START", ctx: ctx0, run: 1 }, { type: "LEAVE" });
    expect(transition(s, REPLY(1))).toEqual({ tag: "idle" });
  });
  test("if the opening line fails, it can be retried, and text typed meanwhile is kept", () => {
    const failed = run({ tag: "idle" }, { type: "START", ctx: ctx0, run: 1 }, { type: "REPLY_FAILED", run: 1, error: "つながりません" });
    expect(failed).toMatchObject({ tag: "ready", error: "つながりません" });
    const again = transition(failed, { type: "SEND", text: "Hello", run: 2 });
    expect(again).toMatchObject({ tag: "waiting", run: 2, draft: "Hello" });
    if (again.tag === "waiting") expect(again.ctx.msgs).toHaveLength(1);          // the learner's text was not sent as a turn
    expect(transition(again, REPLY(2))).toMatchObject({ tag: "ready", draft: "Hello" });
    expect(transition(failed, { type: "RETRY", run: 3 })).toMatchObject({ tag: "waiting", run: 3 });
  });
  test("an empty reply counts as a failure", () => {
    const s = run({ tag: "idle" }, { type: "START", ctx: ctx0, run: 1 }, REPLY(1, "  "));
    expect(s.tag).toBe("ready");
    if (s.tag === "ready") { expect(s.error).not.toBe(""); expect(s.ctx.items).toHaveLength(0); }
  });
});

describe("the learner's turn", () => {
  test("SEND adds the line and waits; the reply comes back as the next turn", () => {
    const s = run(turn(), { type: "DRAFT", text: "I am CTO" }, { type: "SEND", text: "I am CTO", run: 2 });
    expect(s).toMatchObject({ tag: "waiting", run: 2, draft: "" });
    const after = transition(s, REPLY(2, "Nice.", false, true));
    expect(after.tag).toBe("ready");
    if (after.tag === "ready") { expect(after.ctx.items.map((i) => i.who)).toEqual(["ai", "me", "ai"]); expect(after.ctx.done).toBe(true); }
  });
  test("blank text is not sent", () => { const s = turn(); expect(transition(s, { type: "SEND", text: "   ", run: 2 })).toBe(s); });
  test("when a sent line gets no answer it is taken back into the box", () => {
    const s = run(turn(), { type: "SEND", text: "I am CTO", run: 2 }, { type: "REPLY_FAILED", run: 2, error: "混み合っています" });
    expect(s).toMatchObject({ tag: "ready", draft: "I am CTO", error: "混み合っています" });
    if (s.tag === "ready") { expect(s.ctx.items).toHaveLength(1); expect(s.ctx.msgs).toHaveLength(2); }
  });
  test("nothing can be sent or finished while waiting for the partner", () => {
    const s = run(turn(), { type: "SEND", text: "Hi", run: 2 });
    for (const e of [{ type: "SEND", text: "again", run: 3 }, { type: "FINISH", run: 3 }, { type: "MIC_START", lang: "en-US" }, { type: "HINTS" }, { type: "DRAFT", text: "x" }] as TalkEvent[]) expect(transition(s, e)).toBe(s);
  });
  test("asking for hints is counted once per turn", () => {
    const s = run(turn(), { type: "HINTS" }, { type: "HINTS" });
    expect(s).toMatchObject({ tag: "ready", hints: true });
    if (s.tag === "ready") expect(s.ctx.hintCount).toBe(1);
    const closed = run(s, { type: "HINTS_CLOSE" }, { type: "HINTS" });               // closing and reopening counts again
    if (closed.tag === "ready") expect(closed.ctx.hintCount).toBe(2);
    const next = run(s, { type: "SEND", text: "Yes", run: 2 }, REPLY(2));
    expect(next).toMatchObject({ hints: false });
  });
  test("a translation can be revealed for one line", () => {
    const s = transition(turn(), { type: "SHOW_JA", index: 0 });
    if (s.tag === "ready") expect(s.ctx.items[0].showJa).toBe(true);
  });
});

describe("microphone and speech", () => {
  test("heard text is added to what was typed, and the box is locked while listening", () => {
    const s = run(turn(), { type: "DRAFT", text: "Well" }, { type: "MIC_START", lang: "en-US" });
    expect(s).toMatchObject({ tag: "listening", lang: "en-US", base: "Well" });
    expect(transition(s, { type: "DRAFT", text: "typed" })).toBe(s);
    const heard = run(s, { type: "MIC_TEXT", text: "Well I am the CTO" }, { type: "MIC_END", error: "" });
    expect(heard).toMatchObject({ tag: "ready", draft: "Well I am the CTO", error: "" });
  });
  test("a microphone problem is reported and the typed text survives", () => {
    const s = run(turn(), { type: "DRAFT", text: "Well" }, { type: "MIC_START", lang: "ja-JP" }, { type: "MIC_END", error: "マイクが許可されていません。" });
    expect(s).toMatchObject({ tag: "ready", draft: "Well", error: "マイクが許可されていません。" });
  });
  test("microphone events outside listening are ignored", () => {
    const s = turn();
    expect(transition(s, { type: "MIC_TEXT", text: "x" })).toBe(s);
    expect(transition(s, { type: "MIC_END", error: "x" })).toBe(s);
  });
  test("a line can be sent straight from listening", () => {
    const s = run(turn(), { type: "MIC_START", lang: "en-US" }, { type: "MIC_TEXT", text: "Hello" }, { type: "SEND", text: "Hello", run: 2 });
    expect(s.tag).toBe("waiting");
  });
  test("while the partner's line is read aloud the learner can already act; the end of speech hands over the turn", () => {
    const speaking = run({ tag: "idle" }, { type: "START", ctx: ctx0, run: 1 }, REPLY(1, "Hi!", true));
    expect(speaking.tag).toBe("speaking");
    expect(transition(speaking, { type: "SPOKEN" })).toMatchObject({ tag: "ready", error: "" });
    expect(transition(speaking, { type: "DRAFT", text: "Hi" })).toMatchObject({ tag: "speaking", draft: "Hi" });
    expect(transition(speaking, { type: "MIC_START", lang: "en-US" }).tag).toBe("listening");
    expect(transition(speaking, { type: "SEND", text: "Hi", run: 2 }).tag).toBe("waiting");
    expect(transition(turn(), { type: "SPOKEN" })).toEqual(turn());                 // a late "finished speaking" changes nothing
  });
});

describe("review", () => {
  const spoke = () => run(turn(), { type: "SEND", text: "I am CTO", run: 2 }, REPLY(2));
  const result = { summary: "ok", good: [], ids: [], retries: [], facts: [] };
  test("a conversation cannot be reviewed before the learner has said anything", () => { const s = turn(); expect(transition(s, { type: "FINISH", run: 5 })).toBe(s); });
  test("FINISH reviews; the result ends the conversation; LEAVE returns to the start", () => {
    const reviewing = transition(spoke(), { type: "FINISH", run: 5 });
    expect(reviewing).toMatchObject({ tag: "reviewing", run: 5 });
    const done = transition(reviewing, { type: "REVIEW_OK", run: 5, result });
    expect(done).toMatchObject({ tag: "reviewed", result });
    expect(transition(done, { type: "LEAVE" })).toEqual({ tag: "idle" });
    expect(transition(done, { type: "START", ctx: ctx0, run: 6 }).tag).toBe("waiting");
  });
  test("a failed review returns to the conversation with nothing lost", () => {
    const s = run(spoke(), { type: "FINISH", run: 5 }, { type: "REVIEW_FAILED", run: 5, error: "作れませんでした" });
    expect(s).toMatchObject({ tag: "ready", error: "作れませんでした" });
    if (s.tag === "ready") expect(s.ctx.items).toHaveLength(3);
  });
  test("a late reply or a stale review result cannot disturb a review", () => {
    const reviewing = transition(spoke(), { type: "FINISH", run: 5 });
    expect(transition(reviewing, REPLY(2))).toBe(reviewing);
    expect(transition(reviewing, { type: "REVIEW_OK", run: 4, result })).toBe(reviewing);
    expect(transition(reviewing, { type: "SEND", text: "x", run: 6 })).toBe(reviewing);
  });
});

test("the context is never mutated: every transition builds a new one", () => {
  const frozen = JSON.stringify(ctx0);
  const s = run(turn(), { type: "HINTS" }, { type: "SEND", text: "Hi", run: 2 }, REPLY(2), { type: "SHOW_JA", index: 0 });
  expect(JSON.stringify(ctx0)).toBe(frozen);
  expect(s.tag).toBe("ready");
});

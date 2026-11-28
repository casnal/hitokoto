import { expect, test } from "vitest";
import { transition, type QuizEvent, type QuizState } from "../src/quiz/machine";

const run = (s: QuizState, ...events: QuizEvent[]) => events.reduce(transition, s);
const answering = () => run({ tag: "none" }, { type: "PICK", run: 1 }, { type: "PICKED", run: 1, card: { id: "a", learn: false } });

test("picking shows a learn card for a new sentence and a recall card for a seen one", () => {
  expect(run({ tag: "none" }, { type: "PICK", run: 1 }, { type: "PICKED", run: 1, card: { id: "a", learn: true } })).toEqual({ tag: "learn", id: "a" });
  expect(answering()).toMatchObject({ tag: "answering", id: "a", answer: "" });
  expect(run({ tag: "none" }, { type: "PICK", run: 1 }, { type: "PICKED", run: 1, card: null })).toEqual({ tag: "none" });
});
test("a second PICK, or the result of an older pick, does not replace the card being answered", () => {
  const s = run(answering(), { type: "ANSWER", text: "I live in Sapporo" });
  expect(transition(s, { type: "PICK", run: 2 })).toBe(s);
  expect(transition(s, { type: "PICKED", run: 1, card: { id: "b", learn: false } })).toBe(s);
  const picking = transition({ tag: "none" }, { type: "PICK", run: 3 });
  expect(transition(picking, { type: "PICKED", run: 2, card: { id: "b", learn: false } })).toBe(picking);
});
test("after copying a new sentence aloud, it is marked seen and another card is chosen", () => {
  expect(transition({ tag: "learn", id: "a" }, { type: "COPIED", run: 2 })).toEqual({ tag: "picking", run: 2, skipId: "a", seenId: "a" });
});
test("checking needs an answer; the result shows it; NEXT moves on", () => {
  const empty = answering();
  expect(transition(empty, { type: "CHECK", run: 2 })).toBe(empty);
  const checking = run(empty, { type: "ANSWER", text: " i live in sapporo " }, { type: "CHECK", run: 2 });
  expect(checking).toEqual({ tag: "checking", id: "a", answer: "i live in sapporo", spoken: false, run: 2, gaveUp: false });
  expect(transition(checking, { type: "ANSWER", text: "x" })).toBe(checking);
  const result = transition(checking, { type: "CHECKED", run: 2, ok: true, note: "よし", mastered: false });
  expect(result).toMatchObject({ tag: "result", ok: true, answer: "i live in sapporo" });
  expect(transition(result, { type: "NEXT", run: 3 })).toEqual({ tag: "picking", run: 3, skipId: "a" });
});
test("a stale check result is ignored, and a failed check gives the answer back", () => {
  const checking = run(answering(), { type: "ANSWER", text: "hello" }, { type: "CHECK", run: 2 });
  expect(transition(checking, { type: "CHECKED", run: 1, ok: true, note: "", mastered: false })).toBe(checking);
  expect(transition(checking, { type: "CHECK_FAILED", run: 2, error: "混み合っています" })).toMatchObject({ tag: "answering", answer: "hello", error: "混み合っています" });
});
test("giving up is recorded as such", () => {
  const s = run(answering(), { type: "GIVE_UP", run: 2 }, { type: "CHECKED", run: 2, ok: false, note: "お手本を", mastered: false });
  expect(s).toMatchObject({ tag: "result", ok: false, gaveUp: true });
});
test("the microphone fills the answer, and typing is ignored while it is open", () => {
  const s = run(answering(), { type: "ANSWER", text: "I" }, { type: "MIC_START" });
  expect(s).toMatchObject({ listening: true });
  expect(transition(s, { type: "ANSWER", text: "typed" })).toBe(s);
  const heard = run(s, { type: "MIC_TEXT", text: "I live here" }, { type: "MIC_END", error: "" });
  expect(heard).toMatchObject({ tag: "answering", answer: "I live here", listening: false, spoken: true });
  expect(transition(heard, { type: "CHECK", run: 2 })).toMatchObject({ tag: "checking", spoken: true });
  expect(transition(heard, { type: "ANSWER", text: "I live here." })).toMatchObject({ spoken: false });      // edited by hand: no longer a spoken answer
  expect(transition(answering(), { type: "MIC_TEXT", text: "x" })).toEqual(answering());
});
test("RESET clears any card", () => {
  expect(transition(answering(), { type: "RESET" })).toEqual({ tag: "none" });
});

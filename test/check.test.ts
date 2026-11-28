import { expect, test } from "vitest";
import { transition, type CheckEvent, type CheckState } from "../src/check/machine";

const run = (s: CheckState, ...events: CheckEvent[]) => events.reduce(transition, s);
const begin = (n = 2) => transition({ tag: "off" }, { type: "BEGIN", tasks: Array.from({ length: n }, (_, i) => "t" + i), now: 1000 });

test("answers are collected in order with how long each took, then scored", () => {
  const s = run(begin(), { type: "DRAFT", text: " I'm Ken. " }, { type: "SUBMIT", task: "t0", now: 4000, run: 1 });
  expect(s).toMatchObject({ tag: "asking", i: 1, draft: "", since: 4000 });
  const done = run(s, { type: "MIC_START" }, { type: "MIC_TEXT", text: "I work at a company" }, { type: "MIC_END", error: "" }, { type: "SUBMIT", task: "t1", now: 9000, run: 2 });
  expect(done).toEqual({ tag: "scoring", run: 2, answers: [{ task: "t0", text: "I'm Ken.", ms: 3000, spoken: false }, { task: "t1", text: "I work at a company", ms: 5000, spoken: true }] });
  expect(transition(done, { type: "SCORED", run: 2, id: "k1" })).toEqual({ tag: "done", id: "k1" });
});
test("an empty answer is kept as 'could not say it'", () => {
  const s = run(begin(1), { type: "SUBMIT", task: "t0", now: 2000, run: 1 });
  expect(s).toMatchObject({ tag: "scoring", answers: [{ text: "", spoken: false }] });
});
test("typing is ignored while the microphone is open, and editing afterwards makes it a typed answer", () => {
  const listening = run(begin(), { type: "MIC_START" });
  expect(transition(listening, { type: "DRAFT", text: "x" })).toBe(listening);
  const edited = run(listening, { type: "MIC_TEXT", text: "hello" }, { type: "MIC_END", error: "" }, { type: "DRAFT", text: "Hello." });
  expect(edited).toMatchObject({ draft: "Hello.", spoken: false });
});
test("a failed scoring keeps the answers and can be repeated; stale results are ignored", () => {
  const scoring = run(begin(1), { type: "DRAFT", text: "Hi" }, { type: "SUBMIT", task: "t0", now: 2000, run: 5 });
  expect(transition(scoring, { type: "SCORED", run: 4, id: "old" })).toBe(scoring);
  const failed = transition(scoring, { type: "SCORE_FAILED", run: 5, error: "混み合っています" });
  expect(failed).toMatchObject({ tag: "failed", answers: [{ text: "Hi" }] });
  expect(transition(failed, { type: "RETRY", run: 6 })).toMatchObject({ tag: "scoring", run: 6, answers: [{ text: "Hi" }] });
});
test("a check cannot be started twice, and CLOSE ends it from anywhere", () => {
  const s = begin();
  expect(transition(s, { type: "BEGIN", tasks: ["a"], now: 5 })).toBe(s);
  expect(transition(s, { type: "CLOSE" })).toEqual({ tag: "off" });
  expect(transition({ tag: "done", id: "k" }, { type: "BEGIN", tasks: ["a"], now: 5 })).toMatchObject({ tag: "asking", i: 0, n: 1 });
});

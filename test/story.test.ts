import { expect, test } from "vitest";
import { transition, type StoryEvent, type StoryState } from "../src/story/machine";

const run = (s: StoryState, ...events: StoryEvent[]) => events.reduce(transition, s);
const cue = () => run({ tag: "closed" }, { type: "OPEN", id: "e1" }, { type: "STAGE", stage: "cue" });

test("a story opens on listening, then moves to retelling from keywords and from nothing", () => {
  expect(transition({ tag: "closed" }, { type: "OPEN", id: "e1" })).toEqual({ tag: "listen", id: "e1" });
  expect(cue()).toMatchObject({ tag: "telling", stage: "cue", answer: "" });
  expect(transition(cue(), { type: "STAGE", stage: "free" })).toMatchObject({ tag: "telling", stage: "free" });
});
test("a spoken retelling is judged; the result keeps the stage", () => {
  const s = run(cue(), { type: "MIC_START" }, { type: "MIC_TEXT", text: "I went to Taipei" }, { type: "MIC_END", error: "" }, { type: "CHECK", run: 3 });
  expect(s).toMatchObject({ tag: "judging", stage: "cue", answer: "I went to Taipei", run: 3 });
  const done = transition(s, { type: "CHECKED", run: 3, conveyed: true, got: ["台北に行った"], missing: [], note: "よし" });
  expect(done).toMatchObject({ tag: "judged", stage: "cue", conveyed: true });
  expect(transition(done, { type: "STAGE", stage: "free" })).toMatchObject({ tag: "telling", stage: "free", answer: "" });
});
test("nothing to judge without an answer, nor while listening; stale results are ignored", () => {
  expect(transition(cue(), { type: "CHECK", run: 1 })).toEqual(cue());
  const listening = run(cue(), { type: "MIC_START" }, { type: "MIC_TEXT", text: "hi" });
  expect(transition(listening, { type: "CHECK", run: 1 })).toBe(listening);
  expect(transition(listening, { type: "STAGE", stage: "free" })).toBe(listening);
  const judging = run(cue(), { type: "ANSWER", text: "hello" }, { type: "CHECK", run: 5 });
  expect(transition(judging, { type: "CHECKED", run: 4, conveyed: true, got: [], missing: [], note: "" })).toBe(judging);
  expect(transition(judging, { type: "STAGE", stage: "listen" })).toBe(judging);
});
test("a failed check gives the retelling back", () => {
  const s = run(cue(), { type: "ANSWER", text: "hello" }, { type: "CHECK", run: 5 }, { type: "CHECK_FAILED", run: 5, error: "混み合っています" });
  expect(s).toMatchObject({ tag: "telling", answer: "hello", error: "混み合っています" });
});

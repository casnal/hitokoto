// The fixed-task check as a state machine (pure). Effects are in check/effects.ts.
import type { CheckAnswer } from "../types";

export type CheckState =
  | { tag: "off" }
  /** Answering prompt `i`. `since` is when the prompt was shown, to time the answer. */
  | { tag: "asking"; i: number; n: number; answers: CheckAnswer[]; draft: string; spoken: boolean; listening: boolean; error: string; since: number }
  | { tag: "scoring"; answers: CheckAnswer[]; run: number }
  | { tag: "failed"; answers: CheckAnswer[]; error: string }
  | { tag: "done"; id: string };

export type CheckEvent =
  | { type: "BEGIN"; tasks: readonly string[]; now: number }
  | { type: "DRAFT"; text: string }
  | { type: "MIC_START" }
  | { type: "MIC_STOP" }
  | { type: "MIC_TEXT"; text: string }
  | { type: "MIC_END"; error: string }
  | { type: "SUBMIT"; task: string; now: number; run: number }
  | { type: "SCORED"; run: number; id: string }
  | { type: "SCORE_FAILED"; run: number; error: string }
  | { type: "RETRY"; run: number }
  | { type: "CLOSE" };

export function transition(s: CheckState, e: CheckEvent): CheckState {
  switch (e.type) {
    case "BEGIN": return s.tag === "off" || s.tag === "done" ? { tag: "asking", i: 0, n: e.tasks.length, answers: [], draft: "", spoken: false, listening: false, error: "", since: e.now } : s;
    case "DRAFT": return s.tag === "asking" && !s.listening ? { ...s, draft: e.text, spoken: false, error: "" } : s;
    case "MIC_START": return s.tag === "asking" && !s.listening ? { ...s, listening: true, error: "" } : s;
    case "MIC_STOP": return s;                                                 // the state changes when the recogniser reports MIC_END
    case "MIC_TEXT": return s.tag === "asking" && s.listening ? { ...s, draft: e.text, spoken: true } : s;
    case "MIC_END": return s.tag === "asking" && s.listening ? { ...s, listening: false, error: e.error } : s;
    case "SUBMIT": {
      // an empty answer is allowed: "could not say it" is a result too
      if (s.tag !== "asking") return s;
      const answers = [...s.answers, { task: e.task, text: s.draft.trim().slice(0, 600), ms: Math.max(0, e.now - s.since), spoken: s.spoken && !!s.draft.trim() }];
      return s.i + 1 < s.n ? { tag: "asking", i: s.i + 1, n: s.n, answers, draft: "", spoken: false, listening: false, error: "", since: e.now } : { tag: "scoring", answers, run: e.run };
    }
    case "SCORED": return s.tag === "scoring" && s.run === e.run ? { tag: "done", id: e.id } : s;
    case "SCORE_FAILED": return s.tag === "scoring" && s.run === e.run ? { tag: "failed", answers: s.answers, error: e.error } : s;
    case "RETRY": return s.tag === "failed" ? { tag: "scoring", answers: s.answers, run: e.run } : s;     // the answers are kept; only the scoring is repeated
    case "CLOSE": return s.tag === "off" ? s : { tag: "off" };
    default: { const never: never = e; return never; }
  }
}

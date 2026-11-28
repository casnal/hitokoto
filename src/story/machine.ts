// Practising one story: listen and copy, retell from keywords, retell from nothing. Pure; effects are in story/effects.ts.

export type Stage = "cue" | "free";
export type StoryState =
  | { tag: "closed" }
  | { tag: "listen"; id: string }
  | { tag: "telling"; id: string; stage: Stage; answer: string; spoken: boolean; listening: boolean; error: string }
  | { tag: "judging"; id: string; stage: Stage; answer: string; run: number }
  | { tag: "judged"; id: string; stage: Stage; answer: string; conveyed: boolean; got: string[]; missing: string[]; note: string };

export type StoryEvent =
  | { type: "OPEN"; id: string }
  | { type: "STAGE"; stage: Stage | "listen" }
  | { type: "ANSWER"; text: string }
  | { type: "MIC_START" }
  | { type: "MIC_STOP" }
  | { type: "MIC_TEXT"; text: string }
  | { type: "MIC_END"; error: string }
  | { type: "CHECK"; run: number }
  | { type: "CHECKED"; run: number; conveyed: boolean; got: string[]; missing: string[]; note: string }
  | { type: "CHECK_FAILED"; run: number; error: string }
  | { type: "CLOSE" };

type Telling = Extract<StoryState, { tag: "telling" }>;
const telling = (id: string, stage: Stage): Telling => ({ tag: "telling", id, stage, answer: "", spoken: false, listening: false, error: "" });

export function transition(s: StoryState, e: StoryEvent): StoryState {
  switch (e.type) {
    case "OPEN": return s.tag === "closed" ? { tag: "listen", id: e.id } : s;
    case "STAGE":
      // moving between stages is allowed except while listening or being judged
      if (s.tag === "closed" || s.tag === "judging" || (s.tag === "telling" && s.listening)) return s;
      return e.stage === "listen" ? { tag: "listen", id: s.id } : telling(s.id, e.stage);
    case "ANSWER": return s.tag === "telling" && !s.listening ? { ...s, answer: e.text, spoken: false, error: "" } : s;
    case "MIC_START": return s.tag === "telling" && !s.listening ? { ...s, listening: true, error: "" } : s;
    case "MIC_STOP": return s;                                                 // the state changes when the recogniser reports MIC_END
    case "MIC_TEXT": return s.tag === "telling" && s.listening ? { ...s, answer: e.text, spoken: true } : s;
    case "MIC_END": return s.tag === "telling" && s.listening ? { ...s, listening: false, error: e.error } : s;
    case "CHECK": return s.tag === "telling" && !s.listening && s.answer.trim() ? { tag: "judging", id: s.id, stage: s.stage, answer: s.answer.trim().slice(0, 1200), run: e.run } : s;
    case "CHECKED": return s.tag === "judging" && s.run === e.run ? { tag: "judged", id: s.id, stage: s.stage, answer: s.answer, conveyed: e.conveyed, got: e.got, missing: e.missing, note: e.note } : s;
    case "CHECK_FAILED": return s.tag === "judging" && s.run === e.run ? { ...telling(s.id, s.stage), answer: s.answer, error: e.error } : s;
    case "CLOSE": return s.tag === "closed" ? s : { tag: "closed" };
    default: { const never: never = e; return never; }
  }
}

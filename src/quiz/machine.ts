// Say-it-again practice as a state machine (pure). Effects are in quiz/effects.ts.

export type QuizState =
  | { tag: "none" }
  /** Choosing the next card. `seenId` is a card just copied aloud, to be marked as seen first. */
  | { tag: "picking"; run: number; skipId?: string; seenId?: string }
  /** First meeting with a sentence: listen and copy it. */
  | { tag: "learn"; id: string }
  /** `spoken`: the answer came from the microphone, so it can be checked for whether it was understood. */
  | { tag: "answering"; id: string; answer: string; spoken: boolean; listening: boolean; error: string }
  | { tag: "checking"; id: string; answer: string; spoken: boolean; run: number; gaveUp: boolean }
  | { tag: "result"; id: string; answer: string; spoken: boolean; ok: boolean; note: string; gaveUp: boolean; mastered: boolean };

export type QuizEvent =
  | { type: "PICK"; run: number }
  | { type: "PICKED"; run: number; card: { id: string; learn: boolean } | null }
  | { type: "COPIED"; run: number }
  | { type: "ANSWER"; text: string }
  | { type: "MIC_START" }
  | { type: "MIC_STOP" }
  | { type: "MIC_TEXT"; text: string }
  | { type: "MIC_END"; error: string }
  | { type: "CHECK"; run: number }
  | { type: "GIVE_UP"; run: number }
  | { type: "CHECKED"; run: number; ok: boolean; note: string; mastered: boolean }
  | { type: "CHECK_FAILED"; run: number; error: string }
  | { type: "NEXT"; run: number }
  | { type: "RESET" };

export function transition(s: QuizState, e: QuizEvent): QuizState {
  switch (e.type) {
    case "PICK": return s.tag === "none" ? { tag: "picking", run: e.run } : s;
    case "PICKED":
      if (s.tag !== "picking" || s.run !== e.run) return s;
      if (!e.card) return { tag: "none" };
      return e.card.learn ? { tag: "learn", id: e.card.id } : { tag: "answering", id: e.card.id, answer: "", spoken: false, listening: false, error: "" };
    case "COPIED": return s.tag === "learn" ? { tag: "picking", run: e.run, skipId: s.id, seenId: s.id } : s;

    case "ANSWER": return s.tag === "answering" && !s.listening ? { ...s, answer: e.text, spoken: false, error: "" } : s;
    case "MIC_START": return s.tag === "answering" && !s.listening ? { ...s, listening: true, error: "" } : s;
    case "MIC_STOP": return s;                                                 // the state changes when the recogniser reports MIC_END
    case "MIC_TEXT": return s.tag === "answering" && s.listening ? { ...s, answer: e.text, spoken: true } : s;
    case "MIC_END": return s.tag === "answering" && s.listening ? { ...s, listening: false, error: e.error } : s;

    case "CHECK": return s.tag === "answering" && s.answer.trim() ? { tag: "checking", id: s.id, answer: s.answer.trim().slice(0, 300), spoken: s.spoken, run: e.run, gaveUp: false } : s;
    case "GIVE_UP": return s.tag === "answering" ? { tag: "checking", id: s.id, answer: "", spoken: false, run: e.run, gaveUp: true } : s;
    case "CHECKED": return s.tag === "checking" && s.run === e.run ? { tag: "result", id: s.id, answer: s.answer, spoken: s.spoken, ok: e.ok, note: e.note, gaveUp: s.gaveUp, mastered: e.mastered } : s;
    case "CHECK_FAILED": return s.tag === "checking" && s.run === e.run ? { tag: "answering", id: s.id, answer: s.answer, spoken: s.spoken, listening: false, error: e.error } : s;

    case "NEXT": return s.tag === "result" ? { tag: "picking", run: e.run, skipId: s.id } : s;
    case "RESET": return s.tag === "none" ? s : { tag: "none" };
    default: { const never: never = e; return never; }
  }
}

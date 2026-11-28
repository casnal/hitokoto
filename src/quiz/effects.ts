// What the practice card's states do.
import { errCopy, judgeCard, markCardSeen, pickCard } from "../logic";
import { createMachine, newRun } from "../machine";
import { listen, micStop, say } from "../speech";
import { emit, ui } from "../state";
import { transition, type QuizEvent, type QuizState } from "./machine";

const listening = (s: QuizState) => s.tag === "answering" && s.listening;

function effects(prev: QuizState, next: QuizState, e: QuizEvent, dispatch: (e: QuizEvent) => void) {
  if (e.type === "MIC_STOP" || (listening(prev) && !listening(next) && e.type !== "MIC_END")) micStop();

  if (next.tag === "picking" && (prev.tag !== "picking" || prev.run !== next.run)) {
    const { run, skipId, seenId } = next, mode = ui.quizMode === "bank" ? "bank" : "mistake";
    (async () => { if (seenId) await markCardSeen(seenId); return pickCard(mode, skipId); })().then(
      (card) => dispatch({ type: "PICKED", run, card }),
      () => dispatch({ type: "PICKED", run, card: null }));
  }
  if (next.tag === "answering" && listening(next) && !listening(prev)) {
    listen("en-US", next.answer, (text) => dispatch({ type: "MIC_TEXT", text }), (error) => dispatch({ type: "MIC_END", error }));
  }
  if (next.tag === "checking" && prev.tag !== "checking") {
    const run = next.run;
    judgeCard(next.id, next.answer, next.gaveUp, next.spoken).then(
      (r) => { dispatch({ type: "CHECKED", run, ok: r.ok, note: r.note, mastered: r.mastered }); if (!r.ok) say(r.en); },
      (err) => dispatch({ type: "CHECK_FAILED", run, error: errCopy(err) }));
  }
}

export const quiz = createMachine<QuizState, QuizEvent>({ tag: "none" }, transition, effects);

export function setQuizMode(mode: "mistake" | "bank") { ui.quizMode = mode; emit(); quiz.dispatch({ type: "RESET" }); }
export const pickNext = () => quiz.dispatch({ type: "PICK", run: newRun() });
export const copied = () => quiz.dispatch({ type: "COPIED", run: newRun() });
export const check = () => quiz.dispatch({ type: "CHECK", run: newRun() });
export const giveUp = () => quiz.dispatch({ type: "GIVE_UP", run: newRun() });
export const next = () => quiz.dispatch({ type: "NEXT", run: newRun() });
/** True while an answer is being written (used to hold back app updates). */
export const quizActive = () => { const s = quiz.get(); return (s.tag === "answering" && !!s.answer) || s.tag === "checking"; };

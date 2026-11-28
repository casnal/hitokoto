// What the fixed-task check's states do.
import { CHECK_TASKS } from "../content";
import { errCopy, scoreCheck } from "../logic";
import { createMachine, newRun } from "../machine";
import { hush, listen, micStop, say } from "../speech";
import { transition, type CheckEvent, type CheckState } from "./machine";

const listening = (s: CheckState) => s.tag === "asking" && s.listening;

function effects(prev: CheckState, next: CheckState, e: CheckEvent, dispatch: (e: CheckEvent) => void) {
  if (e.type === "MIC_STOP" || (listening(prev) && !listening(next) && e.type !== "MIC_END")) micStop();
  if (next.tag === "off") hush();

  // a new prompt: read it aloud
  if (next.tag === "asking" && (prev.tag !== "asking" || prev.i !== next.i)) { say(CHECK_TASKS[next.i].en); window.scrollTo({ top: 0 }); }
  if (next.tag === "asking" && listening(next) && !listening(prev)) {
    listen("en-US", next.draft, (text) => dispatch({ type: "MIC_TEXT", text }), (error) => dispatch({ type: "MIC_END", error }));
  }
  if (next.tag === "scoring" && (prev.tag !== "scoring" || prev.run !== next.run)) {
    const run = next.run;
    scoreCheck(next.answers).then(
      (id) => dispatch({ type: "SCORED", run, id }),
      (err) => dispatch({ type: "SCORE_FAILED", run, error: "採点できませんでした。" + errCopy(err) }));
  }
}

export const check = createMachine<CheckState, CheckEvent>({ tag: "off" }, transition, effects);

export const beginCheck = () => check.dispatch({ type: "BEGIN", tasks: CHECK_TASKS.map((t) => t.id), now: Date.now() });
export const submitAnswer = () => { const s = check.get(); if (s.tag === "asking") check.dispatch({ type: "SUBMIT", task: CHECK_TASKS[s.i].id, now: Date.now(), run: newRun() }); };
export const retryScoring = () => check.dispatch({ type: "RETRY", run: newRun() });
export const closeCheck = () => check.dispatch({ type: "CLOSE" });
/** True while a check is being taken or scored (used to hold back app updates). */
export const checkActive = () => { const t = check.get().tag; return t === "asking" || t === "scoring" || t === "failed"; };

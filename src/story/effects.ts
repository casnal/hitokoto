// What the story practice's states do.
import { errCopy, judgeRetell } from "../logic";
import { createMachine, newRun } from "../machine";
import { hush, listen, micStop } from "../speech";
import { transition, type StoryEvent, type StoryState } from "./machine";

const listening = (s: StoryState) => s.tag === "telling" && s.listening;

function effects(prev: StoryState, next: StoryState, e: StoryEvent, dispatch: (e: StoryEvent) => void) {
  if (e.type === "MIC_STOP" || (listening(prev) && !listening(next) && e.type !== "MIC_END")) micStop();
  if (next.tag === "closed") hush();
  if (next.tag === "telling" && listening(next) && !listening(prev)) {
    listen("en-US", next.answer, (text) => dispatch({ type: "MIC_TEXT", text }), (error) => dispatch({ type: "MIC_END", error }));
  }
  if (next.tag === "judging" && (prev.tag !== "judging" || prev.run !== next.run)) {
    const run = next.run;
    judgeRetell(next.id, next.answer).then(
      (r) => dispatch({ type: "CHECKED", run, ...r }),
      (err) => dispatch({ type: "CHECK_FAILED", run, error: "たしかめられませんでした。" + errCopy(err) }));
  }
}

export const story = createMachine<StoryState, StoryEvent>({ tag: "closed" }, transition, effects);
export const checkRetell = () => story.dispatch({ type: "CHECK", run: newRun() });
/** True while a retelling is being written or judged (used to hold back app updates). */
export const storyActive = () => { const s = story.get(); return (s.tag === "telling" && !!s.answer) || s.tag === "judging"; };

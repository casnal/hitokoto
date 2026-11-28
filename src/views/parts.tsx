// Small pieces shared by the screens.
import { useState, type ReactNode } from "react";
import { deleteMistake, dropSentence, fixSentence } from "../logic";
import { micOK, say, synthOK, type Lang } from "../speech";
import { emit, key, shortDate, ui } from "../state";
import type { Phrase } from "../types";

const PATHS: Record<string, ReactNode> = {
  speaker: <><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" /></>,
  slow: <><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  send: <path d="M4 12l16-8-6 16-2.5-6.5z" />,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  talk: <><path d="M4 5h11a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H9l-4 3v-3.5A3 3 0 0 1 4 13z" /><path d="M18 9h1a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2v2.5L16 17" /></>,
  notes: <><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M9 3v18M12.5 8h4M12.5 12h4" /></>,
  retry: <><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" /><path d="M20 4v4.5h-4.5" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" /><path d="M4 20v-4.5h4.5" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
};
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}

/** Plays the model sentence. */
export function Spk({ text }: { text: string }) {
  if (!synthOK) return null;
  return <button className="spk" aria-label="お手本を聞く" onClick={() => say(text)}><Icon name="speaker" /></button>;
}

/** A delete button that asks once more before acting. */
export function ConfirmButton({ label = "消す", onConfirm, className = "btn ghost small", style }: { label?: string; onConfirm: () => void; className?: string; style?: React.CSSProperties }) {
  const [armed, setArmed] = useState(false);
  return <button className={className} style={style} onClick={() => (armed ? onConfirm() : setArmed(true))}>{armed ? "本当に消す" : label}</button>;
}

/** Press-to-talk buttons. `listening` is the language being heard, or "" when the microphone is closed. */
export function MicButtons({ listening, onStart, onStop, disabled, withJapanese = true }: { listening: Lang | ""; onStart: (lang: Lang) => void; onStop: () => void; disabled?: boolean; withJapanese?: boolean }) {
  if (!micOK) return null;
  const enOn = listening === "en-US", jaOn = listening === "ja-JP";
  return (
    <div className="talk-row">
      {withJapanese && <button className={"mic ja" + (jaOn ? " on" : "")} disabled={disabled || enOn} aria-pressed={jaOn} onClick={() => (jaOn ? onStop() : onStart("ja-JP"))}>{jaOn ? "止める" : "日本語で"}</button>}
      <button className={"mic" + (enOn ? " on" : "")} disabled={disabled || jaOn} aria-pressed={enOn} onClick={() => (enOn ? onStop() : onStart("en-US"))}>
        <Icon name="mic" />{enOn ? "聞いています… 押して止める" : "押して英語で話す"}
      </button>
    </div>
  );
}

/** One entry of the mistake notebook. */
export function MistakeCard({ m, removable }: { m: Phrase; removable?: boolean }) {
  const e = m.err!;
  return (
    <div className="entry">
      <div className="entry-top">
        <span className="row" style={{ gap: 6 }}>
          <span className="tag">{e.cat}</span>
          {e.count > 1 && <span className="tag">×{e.count}</span>}
          {m.mastered ? <span className="tag done">克服</span> : m.ok ? <span className="tag done">あと1回で克服</span> : null}
        </span>
        <span>{shortDate(e.at)}</span>
      </div>
      <div className="said">{e.said || "（言えなかった）"}</div>
      <div className="correct" lang="en"><span>{m.en}</span><Spk text={m.en} /></div>
      <div className="meaning">{m.ja}</div>
      {e.reason && <div className="reason">{e.reason}</div>}
      {removable && <ConfirmButton style={{ alignSelf: "flex-end" }} onConfirm={() => void deleteMistake(m)} />}
    </div>
  );
}

/** The learner's own sentences for a step or scene, each with a way to correct it. */
export function OwnList({ own }: { own: Phrase[] }) {
  return <div className="own-list">{own.map((b) => <OwnRow key={b.id} b={b} />)}</div>;
}
function OwnRow({ b }: { b: Phrase }) {
  const [note, setNote] = useState("");
  const open = ui.fix.id === b.id;
  return (
    <div className="own">
      <div className="correct" lang="en">
        <span>{b.en}</span><Spk text={b.en} />
        <button className="spk" onClick={() => { ui.fix.id = open ? "" : b.id; ui.fix.err = ""; emit(); }}>{open ? "とじる" : "直す"}</button>
      </div>
      <div className="tip">{b.ja}</div>
      {open && <>
        <div className="field" style={{ marginTop: 6 }}>
          <label htmlFor="fix-note">どこが違う？ 実際にはどう言う？（日本語でOK）</label>
          <textarea id="fix-note" rows={2} maxLength={300} placeholder="例：横浜は3歳までなので、出身は東京と言う" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn primary small" disabled={ui.fix.busy || !key.value} onClick={() => void fixSentence(b, note)}>{ui.fix.busy ? "直しています…" : "この文を直す"}</button>
          <button className="btn small" disabled={ui.fix.busy} onClick={() => void dropSentence(b)}>この文は使わない</button>
        </div>
        {ui.fix.err && <div className="err" role="alert">{ui.fix.err}</div>}
      </>}
    </div>
  );
}

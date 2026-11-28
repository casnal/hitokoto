// Small pieces shared by the screens.
import { useRef, useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { deleteMistake, dropSentence, fixSentence, recordHeard } from "../logic";
import { matchWords } from "../select";
import { hush, listen, micOK, micStop, say, synthOK, type Lang } from "../speech";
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
  progress: <><path d="M4 19h16" /><path d="M5 15l4-4 3 3 6-7" /><path d="M15 7h3v3" /></>,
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

/**
 * A confirmation before something that cannot be undone. Give `trigger` for a button that opens it, or control it with
 * `open` / `onOpenChange`. `children` says what will be lost and what stays.
 */
export function Confirm({ trigger, open, onOpenChange, title, children, action, onConfirm }: {
  trigger?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; title: string; children?: ReactNode; action: string; onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{children}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel asChild><button className="btn wide">やめる</button></AlertDialogCancel>
          <AlertDialogAction asChild><button className="btn primary wide" onClick={onConfirm}>{action}</button></AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
/** A small "消す" button that asks before deleting. */
export function DeleteButton({ title, children, onConfirm, style }: { title: string; children?: ReactNode; onConfirm: () => void; style?: React.CSSProperties }) {
  return <Confirm title={title} action="削除する" onConfirm={onConfirm} trigger={<button className="btn ghost small" style={style}>消す</button>}>{children}</Confirm>;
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
      {removable && <DeleteButton style={{ alignSelf: "flex-end" }} title="この記録を消しますか？" onConfirm={() => void deleteMistake(m)}><div>「{m.en}」の間違いの記録を消します。{m.src !== "mistake" ? "文そのものは「自分の文」に残ります。" : ""}元には戻せません。</div></DeleteButton>}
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
  const setOpen = (o: boolean) => { if (ui.fix.busy) return; ui.fix.id = o ? b.id : ""; ui.fix.err = ""; emit(); };
  return (
    <div className="own">
      <div className="correct" lang="en">
        <span>{b.en}</span><Spk text={b.en} />
        <button className="spk" onClick={() => setOpen(true)}>直す</button>
      </div>
      <div className="tip">{b.ja}</div>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerTitle>この文を直す</DrawerTitle>
          <DrawerDescription>事実と違う、こうは言わない、という文を書き直します。理由はプロフィールに残り、次からの文にも反映されます。</DrawerDescription>
          <div className="card"><div className="correct" lang="en"><span>{b.en}</span></div><div className="tip">{b.ja}</div></div>
          <div className="field">
            <label htmlFor="fix-note">どこが違う？ 実際にはどう言う？（日本語でOK）</label>
            <textarea id="fix-note" rows={3} maxLength={300} placeholder="例：横浜は3歳までなので、出身は東京と言う" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {ui.fix.err && <div className="err" role="alert">{ui.fix.err}</div>}
          <div className="row">
            <button className="btn primary wide" disabled={ui.fix.busy || !key.value} onClick={() => void fixSentence(b, note)}>{ui.fix.busy ? "直しています…" : "この文を直す"}</button>
            <button className="btn wide" disabled={ui.fix.busy} onClick={() => void dropSentence(b)}>この文は使わない</button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

/** A sentence with each word marked as heard or not heard by the speech recogniser. */
export function HeardWords({ target, heard }: { target: string; heard: string }) {
  const m = matchWords(target, heard);
  return <>
    <div className="heard" lang="en">{m.words.map((x, i) => <span key={i} className={"w " + (x.ok ? "ok" : "ng")}>{x.w}</span>)}</div>
    <div className="tip">{m.total} 語のうち {m.hit} 語が通じました{m.hit === m.total ? "。" : "。色のついた単語は、別の言葉に聞き取られています。"}</div>
  </>;
}

/** Say one word on its own. Without a sentence around it the recogniser cannot guess from context, so this is the stricter test. */
export function WordDrill({ word }: { word: string }) {
  const [state, setState] = useState<"idle" | "listening" | "done">("idle");
  const [heard, setHeard] = useState("");
  const [msg, setMsg] = useState("");
  const latest = useRef("");
  const ok = state === "done" && matchWords(word, heard).hit === 1;
  const start = () => {
    if (state === "listening") { micStop(); return; }
    latest.current = ""; setHeard(""); setMsg(""); setState("listening");
    listen("en-US", "", (t) => { latest.current = t; setHeard(t); }, (error) => {
      setMsg(error); setState(latest.current ? "done" : "idle");
      if (latest.current) void recordHeard("word", word, latest.current);
    });
  };
  return (
    <div className="drill">
      <button className={"btn small" + (state === "listening" ? " rec" : "")} onClick={start} lang="en">{state === "listening" ? "聞いています…" : word}</button>
      <Spk text={word} />
      {state === "done" && <span className={ok ? "ok" : "err"}>{ok ? "通じました" : "「" + heard + "」と聞き取られました"}</span>}
      {msg && <span className="err">{msg}</span>}
    </div>
  );
}

const canRecord = typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices;
/** Record your own voice and listen to it against the model. Nothing is stored or sent: the recording lives only until the card changes. */
export function VoiceCompare({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "rec" | "ready">("idle");
  const [msg, setMsg] = useState("");
  const rec = useRef<MediaRecorder | null>(null), url = useRef(""), timer = useRef(0);
  if (!canRecord) return null;
  const stop = () => { window.clearTimeout(timer.current); if (rec.current && rec.current.state !== "inactive") rec.current.stop(); };
  const start = async () => {
    if (state === "rec") return stop();
    hush(); setMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream), chunks: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (url.current) URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType }));
        setState("ready");
      };
      rec.current = mr; mr.start(); setState("rec");
      timer.current = window.setTimeout(stop, 8000);          // a sentence, not a speech
    } catch { setMsg("録音できませんでした。マイクの許可を確かめてください。"); setState("idle"); }
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row">
        <button className={"btn small" + (state === "rec" ? " rec" : "")} onClick={() => void start()}>{state === "rec" ? "止める" : "自分の声を録る"}</button>
        <button className="btn small" disabled={state !== "ready"} onClick={() => { hush(); void new Audio(url.current).play(); }}>自分の声を聞く</button>
        {synthOK && <button className="btn small" onClick={() => say(text)}>お手本を聞く</button>}
      </div>
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

// Speech out (the device's English voice) and speech in (the browser's recognition).
// This module holds no app state: callers pass callbacks and decide what the results mean.
import { live } from "./state";

export const synthOK = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
let enVoice: SpeechSynthesisVoice | null = null;
function pickVoice(): SpeechSynthesisVoice | null {
  if (!synthOK) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^en(-|_)/i.test(v.lang));
  return vs.find((v) => /en[-_]US/i.test(v.lang) && /Google|Natural|Samantha|Aria|Jenny/i.test(v.name)) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
if (synthOK) { enVoice = pickVoice(); speechSynthesis.onvoiceschanged = () => { enVoice = pickVoice(); }; }

/**
 * Read `text` aloud. `onEnd` is called exactly once when it finishes, is cut off, or cannot start.
 * Some Android builds never report the end of speech, so a timer sized to the text stands in for it.
 */
export function say(text: string, opts: { slow?: boolean; onEnd?: () => void } = {}) {
  let ended = false;
  const end = () => { if (ended) return; ended = true; clearTimeout(timer); if (opts.onEnd) opts.onEnd(); };
  const timer = setTimeout(end, 4000 + text.length * (opts.slow ? 180 : 120));
  if (!synthOK) { end(); return; }
  micStop();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US"; u.rate = opts.slow ? 0.7 : Math.min(1, 0.8 + 0.05 * live.level);
  if (enVoice) u.voice = enVoice;
  u.onend = end; u.onerror = end;
  speechSynthesis.speak(u);
}
export function quiet() { if (synthOK) speechSynthesis.cancel(); }
export function hush() { micStop(); quiet(); }

/* eslint-disable @typescript-eslint/no-explicit-any -- SpeechRecognition is not in the standard DOM typings */
const SRClass: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const micOK = !!SRClass;
export type Lang = "en-US" | "ja-JP";
let rec: any = null;

export function micStop() { if (rec) { try { rec.stop(); } catch { /* already stopped */ } } }

const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "マイクが許可されていません。ブラウザのサイト設定でマイクを「許可」にしてください。",
  "service-not-allowed": "マイクが許可されていません。ブラウザのサイト設定でマイクを「許可」にしてください。",
  "no-speech": "声が聞き取れませんでした。ボタンを押してから、はっきり話してみてください。",
  network: "音声認識につながりませんでした。インターネットを確かめてください。",
  "audio-capture": "マイクが見つかりませんでした。",
};
/**
 * Listen once in `lang`. `onText` receives `base` plus what has been heard so far; `onEnd` is called exactly once,
 * with a message for the learner when listening failed and "" otherwise.
 */
export function listen(lang: Lang, base: string, onText: (text: string) => void, onEnd: (error: string) => void) {
  if (!SRClass) { onEnd("このブラウザでは音声認識が使えません。"); return; }
  if (rec) micStop();
  quiet();
  const r = new SRClass();
  r.lang = lang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let err = "", ended = false;
  const end = (msg: string) => { if (ended) return; ended = true; if (rec === r) rec = null; onEnd(msg); };
  r.onresult = (ev: any) => {
    let fin = "", interim = "";
    for (let i = 0; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) fin += t + " "; else interim = t;   // interim: keep only the latest guess
    }
    onText((base.trim() + " " + fin + interim).replace(/\s+/g, " ").trim());
  };
  r.onerror = (ev: any) => { err = ev.error || "error"; };
  r.onend = () => end(err && err !== "aborted" ? MIC_ERRORS[err] || "音声認識でエラーが起きました（" + err + "）。" : "");
  try { r.start(); rec = r; }
  catch { end("マイクを開始できませんでした。もう一度押してください。"); }
}

// Speech out (the device's English voice) and speech in (the browser's recognition): press, speak, check the text, send.
import { emit, levelNow, ui } from "./state";

export const synthOK = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
let enVoice: SpeechSynthesisVoice | null = null;
function pickVoice(): SpeechSynthesisVoice | null {
  if (!synthOK) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^en(-|_)/i.test(v.lang));
  return vs.find((v) => /en[-_]US/i.test(v.lang) && /Google|Natural|Samantha|Aria|Jenny/i.test(v.name)) || vs.find((v) => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
if (synthOK) { enVoice = pickVoice(); speechSynthesis.onvoiceschanged = () => { enVoice = pickVoice(); }; }

export function say(text: string, slow = false) {
  if (!synthOK) return;
  micStop();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US"; u.rate = slow ? 0.7 : Math.min(1, 0.8 + 0.05 * levelNow());
  if (enVoice) u.voice = enVoice;
  speechSynthesis.speak(u);
}
export function hush() { micStop(); if (synthOK) speechSynthesis.cancel(); }

/* eslint-disable @typescript-eslint/no-explicit-any -- SpeechRecognition is not in the standard DOM typings */
const SRClass: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
export const micOK = !!SRClass;
let rec: any = null;

export function micStop() { if (rec) { try { rec.stop(); } catch { /* already stopped */ } } }

/** Start listening in `lang`, or stop if already listening. `base` is the text already typed; `onText` receives base + what is heard. */
export function micToggle(lang: "en-US" | "ja-JP", base: string, onText: (text: string) => void) {
  if (!SRClass) return;
  if (rec) { micStop(); return; }
  if (synthOK) speechSynthesis.cancel();
  const r = new SRClass();
  r.lang = lang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let err = "";
  r.onresult = (ev: any) => {
    let fin = "", interim = "";
    for (let i = 0; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) fin += t + " "; else interim = t;   // interim: keep only the latest guess
    }
    onText((base.trim() + " " + fin + interim).replace(/\s+/g, " ").trim());
  };
  r.onerror = (ev: any) => { err = ev.error || "error"; };
  r.onend = () => {
    rec = null; ui.mic.lang = "";
    ui.mic.msg = err === "not-allowed" || err === "service-not-allowed" ? "マイクが許可されていません。ブラウザのサイト設定でマイクを「許可」にしてください。"
      : err === "no-speech" ? "声が聞き取れませんでした。ボタンを押してから、はっきり話してみてください。"
      : err === "network" ? "音声認識につながりませんでした。インターネットを確かめてください。"
      : err === "audio-capture" ? "マイクが見つかりませんでした。"
      : err && err !== "aborted" ? "音声認識でエラーが起きました（" + err + "）。" : "";
    emit();
  };
  try { r.start(); rec = r; ui.mic.lang = lang; ui.mic.msg = ""; }
  catch { rec = null; ui.mic.msg = "マイクを開始できませんでした。もう一度押してください。"; }
  emit();
}

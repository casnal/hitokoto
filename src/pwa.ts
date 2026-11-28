// The installed-app shell: updates, offline notice, install prompt, keeping the screen on.
import { toast } from "sonner";
import { registerSW } from "virtual:pwa-register";
import { checkActive } from "./check/effects";
import { quizActive } from "./quiz/effects";
import { hush } from "./speech";
import { emit, ui } from "./state";
import { talk, talkActive } from "./talk/effects";

export const standalone = () => window.matchMedia("(display-mode: standalone)").matches;
const busyNow = () => talkActive() || quizActive() || checkActive() || ui.plan.busy || !!ui.scene.busyId || ui.scene.adding || !!ui.fix.id || ui.editProfile;

let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null;
export function updateNow() { if (applyUpdate) void applyUpdate(true); else location.reload(); }

/* eslint-disable @typescript-eslint/no-explicit-any -- beforeinstallprompt and wakeLock are not in every DOM typing */
let installEvent: any = null;
export async function promptInstall() {
  const e = installEvent; installEvent = null; ui.shell.canInstall = false;
  if (e) { e.prompt(); try { await e.userChoice; } catch { /* dismissed */ } }
  emit();
}

let wakeLock: any = null;
/** Keep the screen on while a conversation is in progress. */
export async function syncWakeLock() {
  const want = talkActive() && document.visibilityState === "visible";
  try {
    const wl = (navigator as any).wakeLock;
    if (want && !wakeLock && wl) { wakeLock = await wl.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); }
    else if (!want && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch { wakeLock = null; }
}

export function startShell() {
  // A new version: switch at once when nothing is in progress, otherwise offer it and let the learner choose the moment.
  applyUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (!busyNow()) return updateNow();
      toast("新しい版があります。", { id: "update", duration: Infinity, action: { label: "更新する", onClick: updateNow } });
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine) reg.update().catch(() => { /* offline */ }); };
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
      setInterval(check, 60 * 60 * 1000);
    },
  });
  window.addEventListener("online", () => { ui.banner.offline = false; emit(); });
  window.addEventListener("offline", () => { ui.banner.offline = true; emit(); });
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; ui.shell.canInstall = true; emit(); });
  window.addEventListener("appinstalled", () => { installEvent = null; ui.shell.canInstall = false; emit(); });
  document.addEventListener("visibilitychange", () => { void syncWakeLock(); if (document.visibilityState === "hidden") hush(); });
  talk.subscribe(() => void syncWakeLock());
  // The hand-written service worker used before kept its own caches; they are no longer read.
  if ("caches" in window) caches.keys().then((ks) => ks.filter((k) => k.startsWith("hitokoto-app-")).forEach((k) => void caches.delete(k))).catch(() => { /* ignore */ });
  // Ask the browser not to clear the notebook when storage runs low.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then((ok) => { ui.shell.persisted = ok; emit(); }).catch(() => { /* unsupported */ });
}

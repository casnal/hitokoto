import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initDb } from "./db";
import { startShell } from "./pwa";
import { emit, ui } from "./state";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
startShell();
initDb().then(() => { ui.ready = true; emit(); }).catch(() => {
  ui.fatal = "このブラウザではデータを保存できません（プライベートモードや保存の制限が原因のことがあります）。通常のモードのChromeで開いてください。";
  emit();
});

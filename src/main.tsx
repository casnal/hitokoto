import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initDb } from "./db";
import { startShell } from "./pwa";
import { emit, ui } from "./state";
import { applyTheme, watchSystemTheme } from "./theme";
import "./app.css";

applyTheme();          // before the first render, so the chosen theme is there from the start
watchSystemTheme();

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
startShell();
initDb().then(() => { ui.ready = true; emit(); }).catch(() => {
  ui.fatal = "このブラウザではデータを保存できません（プライベートモードや保存の制限が原因のことがあります）。通常のモードのChromeで開いてください。";
  emit();
});

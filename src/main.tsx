import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadStore } from "./db";
import { startShell } from "./pwa";
import { emit, setStore, ui } from "./state";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
startShell();
void loadStore().then((s) => { setStore(s); ui.ready = true; emit(); });

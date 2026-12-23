import React from "react";
import ReactDOM from "react-dom/client";
import { loadPlatform } from "@rightkit/platform-ui";
import { applyStoredThemeSync } from "@rightkit/react-shell";
import "@rightkit/react-shell/shell.css";
import App from "./App";
import { COPY } from "./copy";
import { installLogs } from "./lib/logs";
import { shellReady } from "./lib/shell";
import "./styles.css";

// getPlatform() returns the browser's report until the native platform loads, and the app reads its platform once at
// render, so resolve the native value first. The shell shows the window before this page runs, so a start that fails must
// say so in it. The error is thrown on, for the console.
async function start() {
  const root = document.getElementById("root") as HTMLElement;
  try {
    applyStoredThemeSync({ storageKey: "rightpass.theme" });
    await loadPlatform();
    installLogs();
    ReactDOM.createRoot(root).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  } catch (error) {
    root.setAttribute("role", "alert");
    root.textContent = COPY.startFailed;
    throw error;
  }
  await shellReady();
}

void start();

import { loadPlatform } from "@rightkit/platform-ui";
import { applyStoredThemeSync } from "@rightkit/react-shell";
import { bootstrapWindows } from "@rightkit/react-shell/react";
import "@rightkit/react-shell/shell.css";
import App from "./App";
import { COPY } from "./copy";
import { installLogs } from "./lib/logs";
import { shellReady } from "./lib/shell";
import { UnsavedProvider } from "./lib/unsaved";
import "./styles.css";

// getPlatform() returns the browser's report until the native platform loads, and the app reads its platform once at
// render, so resolve the native value first. The shell shows the window before this page runs, so a start that fails must
// say so in it. The error is thrown on, for the console.
async function start() {
  await bootstrapWindows({
    failureMessage: COPY.startFailed,
    before: () => applyStoredThemeSync({ storageKey: "ward.theme" }),
    hub: {
      strictMode: true,
      render: async () => {
        await loadPlatform();
        installLogs();
        return <UnsavedProvider><App /></UnsavedProvider>;
      },
    },
  });
  await shellReady();
}

void start();

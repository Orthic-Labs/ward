import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import init, { LockGuard, SyncTimer } from "rp-wasm";
import "@rightkit/react-shell/shell.css";
import "./brand.css";
import "./styles.css";
import App from "./ui/App";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

// Back from Cloudflare, some browsers show this page as it was when it left. It starts again, so that the core decides.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) window.location.reload();
});

// The lock and sync rules are the wasm package's, so it loads before the first screen.
await init();
createRoot(root).render(
  <StrictMode>
    <App guard={new LockGuard()} timer={new SyncTimer()} />
  </StrictMode>,
);

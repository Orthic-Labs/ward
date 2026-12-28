import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./brand.css";
import "./styles.css";
import SetupFlow from "./onboarding/SetupFlow";
import { SessionProvider } from "./ui/session";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(
  <StrictMode>
    <SessionProvider>
      <SetupFlow />
    </SessionProvider>
  </StrictMode>,
);

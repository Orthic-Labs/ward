import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRevokedGate } from "@rightkit/vault-web";
import { COPY } from "../ui/copy";
import { useSession } from "../ui/session";
import { AuthStage, IconShieldCheck } from "../ui/WardChrome";
import { enrollClient } from "./client";
import { E } from "./copy";
import { revocation } from "./revocation";

/**
 * Wraps the whole app. If this browser carries a revocation marker, the unlock and create screens are never rendered:
 * the only thing offered is to set the browser up again. The status read and the acknowledgement are the package's.
 */
export default function RevokedGate({ children }: { children: ReactNode }) {
  const { phase } = useSession();
  const [gate] = useState(() => createRevokedGate({ client: enrollClient, revocation }));
  const { revoked, busy } = useSyncExternalStore(gate.subscribe, gate.getState);
  const previousPhase = useRef(phase);
  useEffect(() => gate.watch(), [gate]);
  useEffect(() => {
    if (previousPhase.current === "unlocked" && phase === "locked") gate.recheck();
    previousPhase.current = phase;
  }, [gate, phase]);

  if (!revoked) return <>{children}</>;
  return (
    <AuthStage
      footer={
        <>
          <IconShieldCheck />
          <span>{COPY.web.sessionNote}</span>
        </>
      }
    >
      <div className="rp-stack" data-testid="revoked">
        <h1>{E.revokedTitle}</h1>
        <p className="rp-notice" data-tone="bad" role="alert">{E.revokedBody}</p>
        <button className="rp-btn rp-btn-full" data-variant="primary" disabled={busy} data-testid="revoked-again" onClick={() => void gate.setUpAgain()}>{E.revokedAgain}</button>
      </div>
    </AuthStage>
  );
}

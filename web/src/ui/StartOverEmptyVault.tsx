import { useState } from "react";
import { O } from "../onboarding/copy";
import { messageOf, useSession } from "./session";

const S = O.startOver;

/**
 * Shown on unlock and `/setup` ONLY when `@rightkit/vault-web` reports that this browser holds a
 * locked, empty, unsynced local vault with no passkey on this device (`session.canResetEmptyVault`).
 * All emptiness checks and storage wiping happen inside `@rightkit/vault-web`.
 */
export default function StartOverEmptyVault({ onReset }: { onReset?: () => void }) {
  const session = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (session.phase !== "locked" || !session.canResetEmptyVault) {
    return null;
  }

  const doReset = async () => {
    setBusy(true);
    setError("");
    try {
      const erased = await session.resetEmptyVault();
      if (!erased) {
        setConfirming(false);
        setError(S.refused);
        return;
      }
      onReset?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  if (confirming) {
    return (
      <div className="rp-panel rp-stack-sm" data-testid="start-over-panel">
        <p className="rp-muted rp-small">{S.confirmBody}</p>
        {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
        <div className="rp-row-plain">
          <button
            className="rp-btn rp-grow"
            data-variant="danger"
            type="button"
            data-testid="start-over-confirm"
            disabled={busy}
            onClick={() => void doReset()}
          >
            {busy ? S.erasing : S.confirmAction}
          </button>
          <button
            className="rp-btn"
            data-variant="ghost"
            type="button"
            disabled={busy}
            onClick={() => { setConfirming(false); setError(""); }}
          >
            {S.cancel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rp-stack-sm" data-testid="start-over-offer">
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
      <p className="rp-faint rp-small">
        {S.prompt}{" "}
        <button
          className="rp-link"
          type="button"
          data-testid="start-over"
          onClick={() => setConfirming(true)}
        >
          {S.action}
        </button>
      </p>
    </div>
  );
}

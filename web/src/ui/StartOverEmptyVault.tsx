import { useEffect, useState } from "react";
import { inspectLocalEmptyVault } from "../lib/local-vault-reset";
import { DB_BLOCKED_MESSAGE, DB_NAME, ENROLL_DB_NAME } from "../lib/product";
import { O } from "../onboarding/copy";
import { messageOf, useSession } from "./session";

const S = O.startOver;

/**
 * Shown on `/setup` and unlock when this browser holds an empty local vault with no Secret Key
 * (and no passkey) on the device, letting the user erase the empty local vault and start over
 * instead of being permanently locked out.
 */
export default function StartOverEmptyVault({ onReset }: { onReset: () => void }) {
  const session = useSession();
  const [canStartOver, setCanStartOver] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (session.phase !== "locked") {
      setCanStartOver(false);
      return;
    }
    let active = true;
    void inspectLocalEmptyVault(globalThis.indexedDB, {
      dbName: DB_NAME,
      enrollDbName: ENROLL_DB_NAME,
      blockedMessage: DB_BLOCKED_MESSAGE,
    })
      .then((res) => {
        if (active) setCanStartOver(res.canStartOver);
      })
      .catch(() => {
        if (active) setCanStartOver(false);
      });
    return () => {
      active = false;
    };
  }, [session.phase]);

  if (session.phase !== "locked" || !canStartOver) {
    return null;
  }

  const doReset = async () => {
    setBusy(true);
    setError("");
    try {
      const erased = await session.resetLocalEmptyVault();
      if (!erased) {
        setCanStartOver(false);
        setConfirming(false);
        setError(S.refused);
        return;
      }
      onReset();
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

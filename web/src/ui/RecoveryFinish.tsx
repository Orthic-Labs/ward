import { useEffect, useRef, useState } from "react";
import { finishRecovery } from "@rightkit/vault-web";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { VaultCallError } from "../lib/vault-web";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.recovery;

type Stage = "working" | "missing" | "newcode";

/**
 * Finishes a recovery the unlocked vault holds. Repeats `recovery.finish` until it reports finished (the package bounds the
 * repeats), stops at missing keys, then shows the new code until the person says it is saved, and only then calls
 * `recovery.saved`. The worker returns the same code on every call until then, so this also resumes a recovery begun
 * before a restart.
 */
export default function RecoveryFinish({ onSaved }: { onSaved: () => void }) {
  const { call } = useSession();
  const [stage, setStage] = useState<Stage>("working");
  const [missingKeys, setMissingKeys] = useState(0);
  const [newCode, setNewCode] = useState("");
  const [acceptMissing, setAcceptMissing] = useState(false);
  const [error, setError] = useState("");
  // Starts busy: the first run begins on mount, so no retry button shows before it.
  const [busy, setBusy] = useState(true);
  // `recovery.finish` is repeatable, but two runs at once would contend for the sync step, so the first mount starts it.
  const started = useRef(false);

  const finish = async (accept: boolean) => {
    const outcome = await finishRecovery((skipMissing) => call("recovery.finish", { acceptMissing: skipMissing }), accept);
    if (outcome.kind === "missing") {
      setMissingKeys(outcome.missingKeys);
      setStage("missing");
      return;
    }
    if (outcome.kind === "newcode") {
      setNewCode(outcome.newCode);
      setStage("newcode");
      return;
    }
    throw new VaultCallError("sync", T.finishing);
  };

  const guard = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void guard(() => finish(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only: one run per mount, see `started`.
  }, []);

  const retry = () => void guard(() => finish(acceptMissing));

  const continueWithMissing = () => void guard(async () => {
    setAcceptMissing(true);
    await finish(true);
  });

  const saved = () => void guard(async () => {
    await call("recovery.saved", {});
    setNewCode("");
    onSaved();
  });

  const err = error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="recover-error">{error}</p> : null;

  if (stage === "working") {
    return (
      <main className="rp-center">
        <div className="rp-stack" data-testid="recover-finishing">
          {busy ? <p className="rp-muted" role="status">{T.finishing}</p> : null}
          {err}
          {busy ? null : (
            <div className="rp-row-plain">
              <button className="rp-btn" data-variant="primary" type="button" data-testid="recover-finish-retry" onClick={retry}>{T.finishRetry}</button>
            </div>
          )}
        </div>
      </main>
    );
  }

  if (stage === "missing") {
    return (
      <main className="rp-center">
        <div className="rp-stack" data-testid="recover-missing">
          <h1>{T.missingTitle}</h1>
          <p className="rp-muted">{T.missingBody}</p>
          <p className="rp-muted" data-testid="recover-missing-count">{missingKeys}</p>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="button" data-testid="recover-missing-retry" disabled={busy} onClick={retry}>{T.missingSync}</button>
            <button className="rp-btn" data-variant="danger" type="button" data-testid="recover-missing-continue" disabled={busy} onClick={continueWithMissing}>{T.missingContinue}</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="rp-center">
      <div className="rp-stack" data-testid="recover-newcode">
        <h1>{T.newCodeTitle}</h1>
        <p className="rp-muted">{T.newCodeBody}</p>
        <div className="rp-mono rp-break" data-testid="recover-new-code">{newCode}</div>
        {err}
        <div className="rp-row-plain">
          <button className="rp-btn" data-variant="primary" type="button" data-testid="recover-saved" disabled={busy || newCode === ""} onClick={saved}>{T.saved}</button>
        </div>
      </div>
    </main>
  );
}

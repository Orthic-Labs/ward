// The two passkey panels: a recovery passkey on the account, and passkey unlock for this browser. Each draws what the
// worker reports and passes the person's choice back.
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { createPrfPanel, createRecoveryPasskey, EnrollError, webauthnAvailable } from "@rightkit/vault-web";
import { enrollClient } from "../enroll/client";
import { enrollMessage, ENROLL_MESSAGES } from "../enroll/messages";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";

const T = COPY.web;

/** Wording for a failed passkey step: our own sentence for a passkey refusal, otherwise `other`. */
export const passkeyMessage = (error: unknown, unsupported: string, other: (error: unknown) => string = messageOf): string => {
  if (!(error instanceof EnrollError)) return other(error);
  return error.code === "unsupported" ? unsupported : enrollMessage(error);
};

export function RecoveryPasskey({ onEnabled }: { onEnabled?: (enabled: boolean) => void }) {
  const { call } = useSession();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    call("recovery_passkey_status", {}).then(
      (status) => {
        setEnabled(status.enabled);
        onEnabled?.(status.enabled);
      },
      (refused: unknown) => setError(messageOf(refused)),
    );
  }, [call, onEnabled]);

  const setUp = async () => {
    setBusy(true);
    setError("");
    try {
      const output = await createRecoveryPasskey(await call("recovery_passkey_begin", {}));
      const done = await call("recovery_passkey_finish", { output }, [output]);
      setEnabled(done.enabled);
      onEnabled?.(done.enabled);
    } catch (refused) {
      setError(passkeyMessage(refused, T.recoveryPasskeyUnsupported));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rp-panel rp-stack" data-testid="recovery-passkey">
      <h2>{T.recoveryPasskeyTitle}</h2>
      <p className="rp-muted rp-small">{T.recoveryPasskeyBody}</p>
      {enabled === undefined ? null : <p role="status" data-testid="recovery-passkey-status">{enabled ? T.recoveryPasskeyOn : T.recoveryPasskeyOff}</p>}
      {webauthnAvailable() ? (
        <div>
          <button className="rp-btn" data-variant={enabled ? undefined : "primary"} type="button" data-testid="recovery-passkey-setup" disabled={busy} onClick={() => void setUp()}>
            {busy ? T.passkeyWorking : enabled ? T.recoveryPasskeyReplace : T.recoveryPasskeySetUp}
          </button>
        </div>
      ) : (
        <p className="rp-muted rp-small">{T.passkeyNoBrowser}</p>
      )}
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
    </div>
  );
}

export function UnlockPasskey() {
  const [panel] = useState(() =>
    createPrfPanel({ client: enrollClient, wired: true, describe: enrollMessage, unsupportedMessage: ENROLL_MESSAGES.unsupported }),
  );
  const state = useSyncExternalStore(panel.subscribe, panel.getState);
  useEffect(() => panel.watch(), [panel]);
  const on = state.status?.prf.present === true;

  const enable = (e: FormEvent) => {
    e.preventDefault();
    void panel.enable();
  };

  return (
    <div className="rp-panel rp-stack" data-testid="unlock-passkey-settings">
      <h2>{T.unlockPasskeyTitle}</h2>
      <p className="rp-muted rp-small">{T.unlockPasskeyBody}</p>
      {!state.available ? (
        <p className="rp-muted rp-small">{T.passkeyNoBrowser}</p>
      ) : on ? (
        <>
          <p role="status">{T.unlockPasskeyOn}</p>
          <div>
            <button className="rp-btn" type="button" data-testid="unlock-passkey-disable" disabled={state.busy} onClick={() => void panel.remove()}>{T.unlockPasskeyTurnOff}</button>
          </div>
        </>
      ) : state.asking ? (
        <form className="rp-stack" onSubmit={enable}>
          <label className="rp-field">{COPY.unlock.password}
            <input type="password" autoFocus autoComplete="current-password" data-testid="unlock-passkey-password" value={state.fields.password} onChange={(e) => panel.set("password", e.target.value)} />
          </label>
          <div>
            <button className="rp-btn" data-variant="primary" type="submit" data-testid="unlock-passkey-confirm" disabled={state.busy || !state.ready}>{state.busy ? T.passkeyWorking : T.unlockPasskeyTurnOn}</button>
          </div>
        </form>
      ) : (
        <div>
          <button className="rp-btn" type="button" data-testid="unlock-passkey-enable" onClick={() => panel.ask()}>{T.unlockPasskeyTurnOn}</button>
        </div>
      )}
      {state.error ? <p className="rp-notice" data-tone="bad" role="alert">{state.error}</p> : null}
    </div>
  );
}

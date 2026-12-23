import { useCallback, useEffect, useState, type FormEvent } from "react";
import { enrollClient } from "./client";
import { E } from "./copy";
import { enrollMessage } from "./messages";
import { enrollPrf, webauthnAvailable, type EnrollStatus } from "@rightkit/vault-web";
import { PRF_UNLOCK_WIRED } from "./config";

/**
 * Turn passkey (PRF) unlock on or off. Shown on the devices page, so only while the vault is unlocked, and it still asks
 * for the password and Secret Key: the worker opens its own core with them, and a PRF record can only be made from that.
 * The order of the ceremony is the package's (`enrollPrf`).
 */
export default function PrfPanel() {
  const [status, setStatus] = useState<EnrollStatus | undefined>();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => { enrollClient.call("status", {}).then(setStatus, () => undefined); }, []);
  useEffect(() => { refresh(); return () => { void enrollClient.call("prf_abort", {}).catch(() => undefined); }; }, [refresh]);

  const turnOn = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    void (async () => {
      try {
        await enrollPrf({ client: enrollClient, password, secretKey, accepted: () => { setPassword(""); setSecretKey(""); } });
        setAsking(false);
        refresh();
      } catch (err) {
        const code = (err as { code?: string }).code;
        setError(code === "unsupported" ? E.prfUnsupported : enrollMessage(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const turnOff = () => { setBusy(true); enrollClient.call("prf_remove", {}).then(setStatus, (err: unknown) => setError(enrollMessage(err))).finally(() => setBusy(false)); };

  return (
    <div className="rp-panel rp-stack" data-testid="prf-panel">
      <strong>{E.prfTitle}</strong>
      <p className="rp-muted">{E.prfBody}</p>
      {!PRF_UNLOCK_WIRED || !webauthnAvailable() ? <p className="rp-faint rp-small">{E.prfNotWired}</p> : status?.prf.present ? (
        <>
          <p role="status">{E.prfOn}</p>
          <div><button className="rp-btn" disabled={busy} onClick={turnOff}>{E.prfRemove}</button></div>
        </>
      ) : asking ? (
        <form className="rp-stack" onSubmit={turnOn}>
          <p className="rp-muted rp-small">{E.prfStep1} {E.prfStep2} {E.prfStep3}</p>
          <label className="rp-field">{E.password}<input type="password" autoComplete="current-password" value={password} onChange={(ev) => setPassword(ev.target.value)} /></label>
          <label className="rp-field">{E.secretKey}<input className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(ev) => setSecretKey(ev.target.value)} /></label>
          <div><button className="rp-btn" data-variant="primary" type="submit" disabled={busy || password === "" || secretKey.trim() === ""}>{E.prfOff}</button></div>
        </form>
      ) : (
        <div><button className="rp-btn" onClick={() => setAsking(true)}>{E.prfOff}</button></div>
      )}
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
    </div>
  );
}

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { createPrfPanel } from "@rightkit/vault-web";
import { enrollClient } from "./client";
import { E } from "./copy";
import { enrollMessage } from "./messages";
import { PRF_UNLOCK_WIRED } from "./config";

/**
 * Turn passkey (PRF) unlock on or off. Shown on the devices page, so only while the vault is unlocked, and it still asks
 * for the password and Secret Key. The calls, the secrets and the availability rule are the package's (`createPrfPanel`).
 */
export default function PrfPanel() {
  const [panel] = useState(() =>
    createPrfPanel({ client: enrollClient, wired: PRF_UNLOCK_WIRED, describe: enrollMessage, unsupportedMessage: E.prfUnsupported }),
  );
  const { available, status, asking, fields, ready, busy, error } = useSyncExternalStore(panel.subscribe, panel.getState);
  useEffect(() => panel.watch(), [panel]);

  const turnOn = (e: FormEvent) => { e.preventDefault(); void panel.enable(); };

  return (
    <div className="rp-panel rp-stack" data-testid="prf-panel">
      <strong>{E.prfTitle}</strong>
      <p className="rp-muted">{E.prfBody}</p>
      {!available ? <p className="rp-faint rp-small">{PRF_UNLOCK_WIRED ? E.prfUnsupported : E.prfNotWired}</p> : status?.prf.present ? (
        <>
          <p role="status">{E.prfOn}</p>
          <div><button className="rp-btn" disabled={busy} onClick={() => void panel.remove()}>{E.prfRemove}</button></div>
        </>
      ) : asking ? (
        <form className="rp-stack" onSubmit={turnOn}>
          <p className="rp-muted rp-small">{E.prfStep1} {E.prfStep2} {E.prfStep3}</p>
          <label className="rp-field">{E.password}<input type="password" autoComplete="current-password" value={fields.password} onChange={(ev) => panel.set("password", ev.target.value)} /></label>
          <label className="rp-field">{E.secretKey}<input className="rp-mono" autoComplete="off" spellCheck={false} value={fields.secretKey} onChange={(ev) => panel.set("secretKey", ev.target.value)} /></label>
          <div><button className="rp-btn" data-variant="primary" type="submit" disabled={busy || !ready}>{E.prfOff}</button></div>
        </form>
      ) : (
        <div><button className="rp-btn" onClick={panel.ask}>{E.prfOff}</button></div>
      )}
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
    </div>
  );
}

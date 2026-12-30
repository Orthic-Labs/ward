import { useState, type FormEvent } from "react";
import { VaultCallError } from "@rightkit/vault-web";
import { O } from "../onboarding/copy";
import { copySecret } from "./clipboard";
import { RecoveryPasskey, UnlockPasskey } from "./PasskeyPanels";
import QrCode from "./QrCode";
import { COPY } from "./copy";
import { messageOf, useSession } from "./session";

const T = COPY.web;

/** What this browser is, whether it syncs, plus passkeys, the master password and the authenticator app. */
export default function DevicesPage({ onTurnOnSync, onUpgradeWorker }: { onTurnOnSync: () => void; onUpgradeWorker: () => void }) {
  const { account, syncAddress, call } = useSession();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNotice, setPwNotice] = useState("");
  const [pwError, setPwError] = useState("");

  const [totpEmail, setTotpEmail] = useState("");
  const [totpAccountPassword, setTotpAccountPassword] = useState("");
  const [totpCurrentCode, setTotpCurrentCode] = useState("");
  const [totpSetup, setTotpSetup] = useState<{ seed: string; uri: string }>();
  const [totpConfirmCode, setTotpConfirmCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpNotice, setTotpNotice] = useState("");
  const [totpError, setTotpError] = useState("");

  const submitChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    const cur = currentPassword;
    const next = newPassword;
    const conf = confirmPassword;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPwNotice("");
    setPwError("");
    if (next !== conf) {
      setPwError(T.passwordMismatch);
      return;
    }
    setPwBusy(true);
    try {
      const changed = await call("change_password", { currentPassword: cur, newPassword: next });
      setPwNotice(!changed.passwordChanged ? T.passwordUnconfirmed : changed.syncOwed ? T.passwordSyncOwed : T.passwordChanged);
    } catch (refused) {
      setPwError(refused instanceof VaultCallError ? refused.message : messageOf(refused));
    } finally {
      setPwBusy(false);
    }
  };

  const startTotpEnrollment = async () => {
    setTotpError("");
    setTotpNotice("");
    setTotpBusy(true);
    try {
      setTotpSetup(await call("totp_enroll_prepare", { email: totpEmail, issuer: COPY.app }));
    } catch (refused) {
      setTotpError(refused instanceof VaultCallError ? refused.message : messageOf(refused));
    } finally {
      setTotpBusy(false);
    }
  };

  const verifyAndEnableTotp = async (e: FormEvent) => {
    e.preventDefault();
    if (!totpSetup) return;
    const acctPw = totpAccountPassword;
    const code = totpConfirmCode;
    const existing = totpCurrentCode;
    setTotpAccountPassword("");
    setTotpConfirmCode("");
    setTotpCurrentCode("");
    setTotpError("");
    setTotpNotice("");
    setTotpBusy(true);
    try {
      const checked = await call("totp_enroll_verify", { seed: totpSetup.seed, code });
      if (!checked.valid) {
        setTotpError(T.totpInvalidCode);
        return;
      }
      await call("sign_in", { email: totpEmail, password: acctPw, totp: existing });
      await call("sign_in_bind_email", { email: totpEmail, password: acctPw, totpSeed: totpSetup.seed });
      setTotpSetup(undefined);
      setTotpNotice(T.totpEnabled);
    } catch (refused) {
      setTotpError(refused instanceof VaultCallError ? refused.message : messageOf(refused));
    } finally {
      setTotpBusy(false);
    }
  };

  return (
    <section className="rp-devices-wrap rp-stack" data-testid="devices-page">
      <div className="rp-auth-head">
        <h1>{T.devicesTitle}</h1>
        <p className="rp-muted">{T.devicesBody}</p>
      </div>
      <div className="rp-panel rp-stack">
        <div className="rp-kit-row"><div className="rp-muted rp-small">{T.thisBrowser}</div><div>{T.sessionNote}</div></div>
        {account ? (
          <>
            <hr className="rp-divider" />
            <div className="rp-kit-row"><div className="rp-muted rp-small">{T.accountId}</div><div className="rp-kit-value">{account}</div></div>
          </>
        ) : null}
        <hr className="rp-divider" />
        {syncAddress ? (
          <div className="rp-row-plain">
            <div className="rp-kit-row rp-grow"><div className="rp-muted rp-small">{T.sync}</div><div className="rp-kit-value rp-break">{syncAddress}</div></div>
            <button className="rp-btn" data-testid="upgrade-worker" onClick={onUpgradeWorker}>{O.signIn.upgradeWorker}</button>
          </div>
        ) : (
          <div className="rp-row-plain">
            <span className="rp-grow">{T.syncOff}</span>
            <button className="rp-btn" data-testid="turn-on-sync" onClick={onTurnOnSync}>{O.signUp.connect}</button>
          </div>
        )}
      </div>

      <section className="rp-stack" aria-label={T.securityTitle} data-testid="security-section">
        {syncAddress ? (
          <RecoveryPasskey />
        ) : (
          <div className="rp-panel rp-stack">
            <h2>{T.recoveryPasskeyTitle}</h2>
            <p className="rp-muted rp-small">{T.recoveryPasskeyNeedsSync}</p>
          </div>
        )}
        <UnlockPasskey />
      </section>

      <form className="rp-panel rp-stack" data-testid="change-password-form" onSubmit={(e) => void submitChangePassword(e)}>
        <h2>{T.changePasswordTitle}</h2>
        <label className="rp-field">{T.currentPassword}
          <input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </label>
        <label className="rp-field">{T.newPassword}
          <input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </label>
        <label className="rp-field">{T.confirmPassword}
          <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </label>
        {pwError ? <p className="rp-notice" data-tone="bad" role="alert">{pwError}</p> : null}
        {pwNotice ? <p className="rp-notice" role="status">{pwNotice}</p> : null}
        <div>
          <button className="rp-btn" data-variant="primary" type="submit" disabled={pwBusy || currentPassword === "" || newPassword === "" || confirmPassword === ""}>
            {T.changePasswordSubmit}
          </button>
        </div>
      </form>

      <div className="rp-panel rp-stack" data-testid="totp-enroll-section">
        <h2>{T.totpTitle}</h2>
        <p className="rp-muted rp-small">{T.totpBody}</p>
        <label className="rp-field">{T.totpEmail}
          <input type="email" autoComplete="username" value={totpEmail} onChange={(e) => setTotpEmail(e.target.value)} />
        </label>
        {!totpSetup ? (
          <div>
            <button className="rp-btn" type="button" data-testid="totp-enroll-start" disabled={totpBusy || totpEmail === ""} onClick={() => void startTotpEnrollment()}>
              {T.totpGenerate}
            </button>
          </div>
        ) : (
          <form className="rp-stack" data-testid="totp-enroll-confirm" onSubmit={(e) => void verifyAndEnableTotp(e)}>
            <QrCode text={totpSetup.uri} label={T.totpQrLabel} />
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.totpSeedLabel}</div>
              <div className="rp-mono rp-break" data-testid="totp-seed">{totpSetup.seed}</div>
            </div>
            <div className="rp-kit-row">
              <div className="rp-muted rp-small">{T.totpUriLabel}</div>
              <div className="rp-mono rp-break rp-small" data-testid="totp-uri">{totpSetup.uri}</div>
            </div>
            <div className="rp-row-plain">
              <button className="rp-btn" type="button" onClick={() => void copySecret(totpSetup.seed)}>{O.signUp.copy}</button>
            </div>
            <label className="rp-field">{T.totpAccountPassword}
              <input type="password" autoComplete="current-password" value={totpAccountPassword} onChange={(e) => setTotpAccountPassword(e.target.value)} />
            </label>
            <label className="rp-field">{T.totpCurrentCode}
              <input inputMode="numeric" autoComplete="one-time-code" value={totpCurrentCode} onChange={(e) => setTotpCurrentCode(e.target.value)} />
            </label>
            <label className="rp-field">{T.totpConfirmCode}
              <input inputMode="numeric" autoComplete="one-time-code" value={totpConfirmCode} onChange={(e) => setTotpConfirmCode(e.target.value)} />
            </label>
            <div>
              <button className="rp-btn" data-variant="primary" type="submit" disabled={totpBusy || totpAccountPassword === "" || totpConfirmCode.length !== 6}>
                {T.totpVerifySubmit}
              </button>
            </div>
          </form>
        )}
        {totpError ? <p className="rp-notice" data-tone="bad" role="alert">{totpError}</p> : null}
        {totpNotice ? <p className="rp-notice" role="status">{totpNotice}</p> : null}
      </div>
    </section>
  );
}

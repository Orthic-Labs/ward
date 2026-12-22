import { useRef, useState, type FormEvent } from "react";
import { enrollClient } from "../enroll/client";
import { enrollMessage } from "../enroll/messages";
import { VAULT_WEB_COPY } from "../copy/vault-web";
import { VaultCallError } from "../lib/vault-web";
import RecoveryFinish from "./RecoveryFinish";
import { messageOf, useSession } from "./session";

const T = VAULT_WEB_COPY.recovery;

type Stage = "signin" | "verify" | "unlock" | "finish";

/**
 * Recovery into a browser that holds no vault. The enroll worker signs in with the code and fetches the recovery bundle
 * and sends the new device entry; the vault worker (`recovery.prepare`, `unlock`, then `recovery.finish` and
 * `recovery.saved` in RecoveryFinish) does the cryptography and every local write. The code and the Secret Key are held
 * in component state only until the flow ends.
 */
export default function RecoveryFlow({ onBack }: { onBack: () => void }) {
  const { call, opened } = useSession();
  const [stage, setStage] = useState<Stage>("signin");
  const [account, setAccount] = useState("");
  const [code, setCode] = useState("");
  const [bundle, setBundle] = useState("");
  const [anchor, setAnchor] = useState("");
  const [generation, setGeneration] = useState("");
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [unlockedAccount, setUnlockedAccount] = useState<string | undefined>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const failure = (e: unknown): string => (e instanceof VaultCallError ? messageOf(e) : enrollMessage(e));

  const guard = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  };

  const signIn = (e: FormEvent) => {
    e.preventDefault();
    void guard(async () => {
      await enrollClient.call("recover_code", { account: account.trim(), code: code.trim() });
      setStage("verify");
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void guard(async () => {
      const fetched = await enrollClient.call("recover_bundle", {});
      setBundle(fetched.bundle);
      setStage("unlock");
    });
  };

  // `recovery.prepare` writes the new device's keys locally, so it runs once per attempt. A retry after a failed send or
  // unlock reuses the prepared entry and never prepares a second device. A changed password or Secret Key starts a fresh
  // attempt: the prepared entry was made from the old values and is dropped.
  const prepared = useRef<{ entryJson: string; statementJson: string; newVerifier: string; sent: boolean } | undefined>(undefined);

  const forgetAttempt = () => { prepared.current = undefined; };

  const prepare = (e: FormEvent) => {
    e.preventDefault();
    void guard(async () => {
      const kit = secretKey.trim();
      if (prepared.current === undefined) {
        const made = await call("recovery.prepare", {
          account: account.trim(),
          code: code.trim(),
          bundle,
          anchor: anchor.trim(),
          kitGeneration: Number.parseInt(generation, 10),
          password,
          kit,
        });
        prepared.current = { entryJson: made.entryJson, statementJson: made.statementJson, newVerifier: made.newVerifier, sent: false };
      }
      const entry = prepared.current;
      if (!entry.sent) {
        await enrollClient.call("recover_send", {
          entryJson: entry.entryJson,
          statementJson: entry.statementJson,
          newVerifier: entry.newVerifier,
        });
        entry.sent = true;
      }
      const status = await call("unlock", { password, secretKey: kit });
      setUnlockedAccount(status.account);
      setPassword("");
      setSecretKey("");
      setCode("");
      setBundle("");
      setStage("finish");
    });
  };

  const finished = () => {
    prepared.current = undefined;
    setUnlockedAccount(undefined);
    enrollClient.stop();
    opened(unlockedAccount);
  };

  const cancel = () => {
    void enrollClient.call("recover_cancel", {}).catch(() => undefined);
    onBack();
  };

  const err = error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="recover-error">{error}</p> : null;

  if (stage === "signin") {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={signIn} data-testid="recover-signin">
          <h1>{T.signinTitle}</h1>
          <p className="rp-muted">{T.body}</p>
          <label className="rp-field">{T.accountLabel}
            <input data-testid="recover-account" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={account} onChange={(e) => setAccount(e.target.value)} />
          </label>
          <label className="rp-field">{T.codeLabel}
            <input data-testid="recover-code" className="rp-mono" autoComplete="off" spellCheck={false} type="password" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" data-testid="recover-signin-submit" disabled={busy || account.trim() === "" || code.trim() === ""}>{T.signIn}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{T.cancel}</button>
          </div>
        </form>
      </main>
    );
  }

  if (stage === "verify") {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={verify} data-testid="recover-verify">
          <h1>{T.verifyTitle}</h1>
          <label className="rp-field">{T.anchorLabel}
            <input data-testid="recover-anchor" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={anchor} onChange={(e) => setAnchor(e.target.value)} />
          </label>
          <label className="rp-field">{T.generationLabel}
            <input data-testid="recover-generation" inputMode="numeric" autoComplete="off" value={generation} onChange={(e) => setGeneration(e.target.value)} />
          </label>
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" data-testid="recover-verify-submit" disabled={busy || anchor.trim() === "" || !/^\d{1,9}$/.test(generation.trim())}>{T.verify}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{T.cancel}</button>
          </div>
        </form>
      </main>
    );
  }

  if (stage === "unlock") {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={prepare} data-testid="recover-unlock">
          <h1>{T.unlockTitle}</h1>
          <label className="rp-field">{T.passwordLabel}
            <input data-testid="recover-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => { setPassword(e.target.value); forgetAttempt(); }} />
          </label>
          <label className="rp-field">{T.kitLabel}
            <input data-testid="recover-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => { setSecretKey(e.target.value); forgetAttempt(); }} />
          </label>
          {busy ? <p className="rp-muted" role="status">{T.sending}</p> : null}
          {err}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" data-testid="recover-prepare" disabled={busy || password === "" || secretKey.trim() === ""}>{T.prepare}</button>
          </div>
        </form>
      </main>
    );
  }

  return <RecoveryFinish onSaved={finished} />;
}

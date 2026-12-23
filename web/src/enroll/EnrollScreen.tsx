import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import RecoveryFlow from "../ui/RecoveryFlow";
import { useSession } from "../ui/session";
import UnlockScreen from "../ui/UnlockScreen";
import { enrollClient } from "./client";
import { E } from "./copy";
import { enrollMessage } from "./messages";
import { ENROLL_LIMITS, type EnrollStatus } from "@rightkit/vault-web";

type Mode = "choose" | "create" | "pair" | "recover";

/**
 * The screen for a browser with no vault. Three ways in: create a new vault (the existing screen, untouched), pair with a
 * trusted device, or recover. Pairing and recovery run in the enroll worker; this side holds the typed values only until
 * a call returns. Leaving a flow terminates the worker, which discards every session.
 */
export default function EnrollScreen() {
  const [mode, setMode] = useState<Mode>("choose");
  const leave = () => { enrollClient.stop(); setMode("choose"); };
  if (mode === "create") return <UnlockScreen creating />;
  if (mode === "pair") return <PairFlow onBack={leave} />;
  if (mode === "recover") return <RecoveryFlow onBack={leave} />;
  return (
    <main className="rp-center">
      <div className="rp-stack" data-testid="enroll-choose">
        <h1>{E.chooseTitle}</h1>
        <p className="rp-muted">{E.chooseBody}</p>
        <div><button className="rp-btn" data-variant="primary" data-testid="enroll-create" onClick={() => setMode("create")}>{E.create}</button></div>
        <div><button className="rp-btn" data-testid="enroll-pair" onClick={() => setMode("pair")}>{E.pair}</button></div>
        <div><button className="rp-btn" data-testid="enroll-recover" onClick={() => setMode("recover")}>{E.recover}</button></div>
        <p className="rp-faint rp-small">{COPY.web.sessionNote}</p>
      </div>
    </main>
  );
}

/** After the worker wrote the joined vault: open it in the vault worker with the same password and Secret Key. */
function useFinishUnlock() {
  const { call, opened } = useSession();
  return useCallback(async (password: string, secretKey: string) => {
    try {
      const status = await call("unlock", { password, secretKey: secretKey.trim() });
      opened(status.account);
    } catch {
      // The vault was written and is complete. Whatever stopped the unlock (memory, storage), a reload lands on the
      // normal unlock screen for it. No pairing or recovery state is needed any more.
      enrollClient.stop();
      window.location.reload();
    }
  }, [call, opened]);
}

// ---------------------------------------------------------------------------------------------------------------

function PairFlow({ onBack }: { onBack: () => void }) {
  const finishUnlock = useFinishUnlock();
  const [status, setStatus] = useState<EnrollStatus | undefined>();
  const [invitation, setInvitation] = useState("");
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const polling = useRef(false);
  const step = status?.pair.step ?? "idle";

  // Poll the relay while a step is waiting on the other device. One read at a time.
  useEffect(() => {
    if (step !== "waiting_offer" && step !== "compare" && step !== "waiting_draft" && step !== "waiting_bundle") return;
    const timer = window.setInterval(() => {
      if (polling.current) return;
      polling.current = true;
      enrollClient.call("pair_poll", {}).then(setStatus, (e: unknown) => setError(enrollMessage(e))).finally(() => { polling.current = false; });
    }, ENROLL_LIMITS.pollMs);
    return () => window.clearInterval(timer);
  }, [step]);

  const guard = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try { await work(); } catch (e) { setError(enrollMessage(e)); } finally { setBusy(false); }
  };

  const start = (e: FormEvent) => { e.preventDefault(); void guard(async () => { setStatus(await enrollClient.call("pair_start", { invitation })); setInvitation(""); }); };
  const confirm = (e: FormEvent) => { e.preventDefault(); void guard(async () => { setStatus(await enrollClient.call("pair_confirm", { typed })); setTyped(""); }); };
  const finish = (e: FormEvent) => {
    e.preventDefault();
    void guard(async () => {
      try {
        await enrollClient.call("pair_finish", { password, secretKey });
      } catch (err) {
        // The worker may have ended the session; read its step so the start-over screen shows.
        await enrollClient.call("status", {}).then(setStatus, () => undefined);
        throw err;
      }
      await finishUnlock(password, secretKey);
      setPassword(""); setSecretKey("");
      enrollClient.stop();
    });
  };
  const cancel = () => { void enrollClient.call("pair_cancel", {}).catch(() => undefined); onBack(); };

  if (step === "idle" || (step === "failed" && !status?.pair.error)) {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={start} data-testid="pair-start">
          <h1>{E.pairTitle}</h1>
          <p className="rp-muted">{E.pairBody}</p>
          <label className="rp-field">{E.invitation}
            <input data-testid="pair-invitation" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={invitation} onChange={(ev) => setInvitation(ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || invitation.trim() === ""}>{E.start}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={onBack}>{E.back}</button>
          </div>
        </form>
      </main>
    );
  }

  if (step === "failed") {
    return (
      <main className="rp-center">
        <div className="rp-stack" data-testid="pair-failed">
          <h1>{E.failedTitle}</h1>
          <p className="rp-notice" data-tone="bad" role="alert">{enrollMessage({ code: status?.pair.error })}</p>
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" onClick={() => { void enrollClient.call("pair_cancel", {}).then(setStatus, () => undefined); setError(""); }}>{E.startOver}</button>
            <button className="rp-btn" data-variant="ghost" onClick={onBack}>{E.back}</button>
          </div>
        </div>
      </main>
    );
  }

  if (step === "compare") {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={confirm} data-testid="pair-compare">
          <h1>{E.compareTitle}</h1>
          <p className="rp-muted">{E.compareBody}</p>
          <div className="rp-panel rp-stack">
            <div><div className="rp-muted rp-small">{E.thisCode}</div><div className="rp-mono" data-testid="pair-code">{status?.pair.code}</div></div>
            {status?.pair.deviceId ? <div><div className="rp-muted rp-small">{E.thisDevice}</div><div className="rp-mono rp-break">{status.pair.deviceId}</div></div> : null}
          </div>
          {/* Typed, never pre-filled and never a yes/no: a person who must type the other device's code has to look at it. */}
          <label className="rp-field">{E.otherCode}
            <input data-testid="pair-typed" className="rp-mono" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={12} autoFocus value={typed} onChange={(ev) => setTyped(ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || typed.replace(/\D/g, "").length !== ENROLL_LIMITS.codeDigits}>{E.confirm}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{E.cancel}</button>
          </div>
        </form>
      </main>
    );
  }

  if (step === "ready") {
    return (
      <main className="rp-center">
        <form className="rp-stack" onSubmit={finish} data-testid="pair-ready">
          <h1>{E.readyTitle}</h1>
          <p className="rp-muted">{E.readyBody}</p>
          <label className="rp-field">{E.password}
            <input data-testid="pair-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(ev) => setPassword(ev.target.value)} />
          </label>
          <label className="rp-field">{E.secretKey}
            <input data-testid="pair-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(ev) => setSecretKey(ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || password === "" || secretKey.trim() === ""}>{E.finish}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={cancel}>{E.cancel}</button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="rp-center">
      <div className="rp-stack" data-testid="pair-waiting">
        <h1>{E.pairTitle}</h1>
        <p className="rp-muted" role="status">{step === "waiting_offer" ? E.waitOffer : step === "waiting_draft" ? E.waitApproval : E.waitKeys}</p>
        {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
        <div><button className="rp-btn" data-variant="ghost" onClick={cancel}>{E.cancel}</button></div>
      </div>
    </main>
  );
}

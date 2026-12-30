import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { SignUpAction, SignUpReply, SignUpView } from "@rightkit/vault-web";
import { signUpStore } from "../lib/signup-store";
import { COPY } from "../ui/copy";
import { copySecret } from "../ui/clipboard";
import { RecoveryPasskey } from "../ui/PasskeyPanels";
import { messageOf, useSession } from "../ui/session";
import UnlockScreen from "../ui/UnlockScreen";
import { WardMark } from "../ui/WardChrome";
import { O } from "./copy";

const S = O.signUp;

/**
 * Sign-up (frames W1 and W2). `view.stage` is the Rust machine's answer and picks the screen; each button sends one
 * action. Nothing here orders the steps or judges a value. Coming back from Cloudflare sends the query it came back with.
 */
export default function SignUpFlow({ onDone, onBack, turnOnSync = false, upgradeWorker = false }: { onDone: () => void; onBack?: () => void; turnOnSync?: boolean; upgradeWorker?: boolean }) {
  const { call, phase } = useSession();
  const [view, setView] = useState<SignUpView>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const started = useRef(false);

  const send = useCallback(
    async (action: SignUpAction) => {
      setBusy(true);
      setProblem("");
      try {
        const checkpoint = signUpStore.checkpoint();
        const reply: SignUpReply = await call("signup", { action, ...(checkpoint === undefined ? {} : { checkpoint }) });
        signUpStore.keepCheckpoint(reply.checkpoint);
        if (reply.forgetRedirect) signUpStore.forgetRedirect();
        setView(reply.view);
        if (reply.redirect) {
          signUpStore.keepRedirect(reply.redirect.tabKey, reply.redirect.sealed);
          window.location.assign(reply.redirect.url);
        }
      } catch (error) {
        setProblem(messageOf(error));
      } finally {
        setBusy(false);
      }
    },
    [call],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const redirect = signUpStore.redirect();
    const query = window.location.search;
    if (redirect && query !== "") {
      // The code leaves the address bar before anything else happens to it.
      window.history.replaceState(null, "", window.location.pathname);
      void send({ kind: "returned", query, ...redirect });
    } else {
      void send({ kind: "view" });
    }
  }, [send]);

  // Leaving is recorded by the core, so sign-up is not taken up again by itself.
  const leave = useCallback(async () => {
    await send({ kind: "leave" });
    onDone();
  }, [send, onDone]);
  const asked = useRef(false);
  // A vault that has just got its home is offered a recovery passkey before it is opened.
  const offer = view?.stage === "done" && !view.localOnly && !upgradeWorker && phase === "unlocked";
  useEffect(() => {
    if (view?.stage !== "done") return;
    // "Turn on sync" opens a device-only sign-up again; "Upgrade worker" re-provisions an existing Worker once.
    if (upgradeWorker && !asked.current) {
      asked.current = true;
      void send({ kind: "upgrade_worker" });
    } else if (turnOnSync && view.localOnly && !asked.current) {
      asked.current = true;
      void send({ kind: "turn_on_sync" });
    } else if (!offer) void leave();
  }, [view, offer, turnOnSync, upgradeWorker, send, leave]);

  // The first sync needs the vault open; it runs once it is.
  const synced = useRef(false);
  useEffect(() => {
    if (view?.stage !== "first_sync" || phase !== "unlocked" || synced.current) return;
    synced.current = true;
    void send({ kind: "first_sync" });
  }, [view, phase, send]);

  return (
    <div className="wd-start">
      <header className="wd-start-bar">
        <span className="rp-bar-brand"><WardMark /><span>{COPY.app}</span></span>
        {view ? <span className="rp-faint">{S.stepOf(view.step)}</span> : null}
      </header>
      <main className="wd-start-main">
        {problem || view?.error ? <p className="rp-notice" data-tone="bad" role="alert" data-testid="signup-error">{problem || view?.error}</p> : null}
        {offer ? (
          <PasskeyOffer busy={busy} leave={() => void leave()} />
        ) : view ? <Stage view={view} busy={busy} send={send} onBack={onBack} leave={() => void leave()} /> : <p className="rp-muted" role="status">{S.working}</p>}
      </main>
    </div>
  );
}

type StageProps = { view: SignUpView; busy: boolean; send: (action: SignUpAction) => Promise<void>; onBack: (() => void) | undefined; leave: () => void };

function Stage(props: StageProps) {
  const { view, busy, send } = props;
  switch (view.stage) {
    case "account":
      return <AccountStep {...props} />;
    case "master_password":
    case "creating_account":
      return <MasterStep {...props} />;
    case "recovery_sheet":
      return <SheetStep {...props} />;
    case "connect":
      return (
        <section className="rp-stack" data-testid="signup-connect">
          <h1>{S.connectTitle}</h1>
          <p>{S.connectBody}</p>
          <p className="rp-panel rp-muted">{S.revokeNote}</p>
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" data-testid="connect-cloudflare" disabled={busy} onClick={() => void send({ kind: "connect" })}>{S.connect}</button>
            <button className="rp-btn" data-variant="ghost" disabled={busy} onClick={() => void send({ kind: "later" })}>{S.later}</button>
          </div>
        </section>
      );
    case "sign_in_again":
      return <AgainStep {...props} />;
    case "provisioning":
      return <p className="rp-notice" role="status" data-testid="setup-provisioning">{S.provisioning}</p>;
    case "provision_failed":
      return (
        <section className="rp-stack" data-testid="setup-provision-failed">
          <h1>{S.failedTitle}</h1>
          <p className="rp-muted">{S.revokeNote}</p>
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" data-testid="provision-retry" disabled={busy} onClick={() => void send({ kind: "connect" })}>{S.retry}</button>
            <button className="rp-btn" data-variant="ghost" disabled={busy} onClick={() => void send({ kind: "later" })}>{S.later}</button>
          </div>
        </section>
      );
    case "first_sync":
      return <FirstSyncStep {...props} />;
    case "done":
      return null;
  }
}

/** Offered once, at the end of sign-up. Skipping is always possible; it can be set up later under Devices. */
function PasskeyOffer({ busy, leave }: { busy: boolean; leave: () => void }) {
  const [enabled, setEnabled] = useState(false);
  return (
    <section className="rp-stack wd-narrow" data-testid="signup-passkey">
      <RecoveryPasskey onEnabled={setEnabled} />
      <div>
        <button className="rp-btn" data-variant={enabled ? "primary" : "ghost"} type="button" data-testid="passkey-skip" disabled={busy} onClick={leave}>{enabled ? S.open : COPY.web.passkeySkip}</button>
      </div>
    </section>
  );
}

/** The vault's home is made. After the trip to Cloudflare the vault is opened again first; then it syncs. */
function FirstSyncStep({ view, busy, send, leave }: StageProps) {
  const { phase } = useSession();
  return (
    <section className="rp-stack" data-testid="setup-sync-done">
      <h1>{S.firstSyncTitle}</h1>
      <div className="rp-kit-box"><div className="rp-muted rp-small">{S.address}</div><div className="rp-kit-value rp-break">{view.syncAddress}</div></div>
      {phase === "unlocked" ? (
        <div className="rp-row-plain">
          <button className="rp-btn" data-variant="primary" data-testid="first-sync-retry" disabled={busy} onClick={() => void send({ kind: "first_sync" })}>{busy ? S.syncing : S.retry}</button>
          {/* The address is stored, so the background sync keeps trying. */}
          <button className="rp-btn" data-testid="open-vault" disabled={busy} onClick={leave}>{S.open}</button>
        </div>
      ) : (
        <UnlockScreen />
      )}
    </section>
  );
}

function AccountStep({ busy, send, onBack }: StageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPassword("");
    setConfirm("");
    void send({ kind: "account", email, password });
  };
  return (
    <form className="rp-stack wd-narrow" data-testid="signup-account" onSubmit={submit}>
      <h1>{S.accountTitle}</h1>
      <p className="rp-muted">{S.accountBody}</p>
      <label className="rp-field">{S.email}<input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <label className="rp-field">{S.confirm}<input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
      {confirm !== "" && confirm !== password ? <p className="rp-faint rp-small">{S.mismatch}</p> : null}
      <div className="rp-row-plain">
        <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || email === "" || password === "" || password !== confirm}>{S.next}</button>
        {onBack ? <button className="rp-btn" data-variant="ghost" type="button" onClick={onBack}>{S.back}</button> : null}
      </div>
    </form>
  );
}

function MasterStep({ busy, send }: StageProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPassword("");
    setConfirm("");
    void send({ kind: "master_password", password });
  };
  return (
    <form className="rp-stack wd-narrow" data-testid="signup-master" onSubmit={submit}>
      <h1>{S.masterTitle}</h1>
      <p className="rp-muted">{S.masterBody}</p>
      <label className="rp-field">{S.masterPassword}<input type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <label className="rp-field">{S.confirm}<input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
      {confirm !== "" && confirm !== password ? <p className="rp-faint rp-small">{S.mismatch}</p> : null}
      <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || password === "" || password !== confirm}>{busy ? S.working : S.create}</button>
    </form>
  );
}

/** W1. The code comes from the open vault; the screen, the copy button and the download are fed by the same Rust sheet. */
function SheetStep({ view, busy, send }: StageProps) {
  const { call } = useSession();
  const [sheet, setSheet] = useState<{ code: string; text: string; pdf: Uint8Array<ArrayBuffer> }>();
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    call("recovery_sheet", {}).then(setSheet, (e: unknown) => setProblem(messageOf(e)));
  }, [call]);

  const download = () => {
    if (!sheet) return;
    const url = URL.createObjectURL(new Blob([sheet.pdf], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ward-recovery-sheet.pdf";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="wd-split-start" data-testid="signup-sheet">
      <section className="rp-stack">
        <h1>{S.sheetTitle}</h1>
        {sheet ? <pre className="wd-sheet-text">{sheet.text}</pre> : null}
      </section>
      <section className="rp-stack">
        <div className="rp-panel rp-stack">
          <div className="rp-muted rp-small">{S.sheetCardTitle(view.email)}</div>
          <div className="rp-mono rp-break wd-code" data-testid="recovery-code">{sheet?.code}</div>
          {problem ? <p className="rp-notice" data-tone="bad" role="alert">{problem}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn" data-variant="primary" disabled={!sheet} onClick={download}>{S.download}</button>
            <button className="rp-btn" disabled={!sheet} onClick={() => window.print()}>{S.print}</button>
            <button className="rp-btn" disabled={!sheet} onClick={() => void copySecret(sheet?.text ?? "")}>{S.copy}</button>
          </div>
        </div>
        <label className="rp-row-plain"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />{S.saved}</label>
        <div className="rp-row-plain">
          <button className="rp-btn" disabled={busy || !saved} onClick={() => void send({ kind: "sheet_saved" })}>{S.toCloudflare}</button>
          <span className="rp-faint rp-small">{S.stays}</span>
        </div>
      </section>
    </div>
  );
}

function AgainStep({ busy, send }: StageProps) {
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPassword("");
    void send({ kind: "sign_in_again", password, totp });
  };
  return (
    <form className="rp-stack wd-narrow" onSubmit={submit}>
      <h1>{S.againTitle}</h1>
      <p className="rp-muted">{S.againBody}</p>
      <label className="rp-field">{S.accountPassword}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <label className="rp-field">{S.totp}<input inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={(e) => setTotp(e.target.value)} /></label>
      <div className="rp-row-plain">
        <button className="rp-btn" data-variant="primary" type="submit" disabled={busy || password === ""}>{S.next}</button>
        <button className="rp-btn" data-variant="ghost" type="button" onClick={() => void send({ kind: "later" })}>{S.later}</button>
      </div>
    </form>
  );
}

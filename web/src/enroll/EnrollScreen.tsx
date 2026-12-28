import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { COPY } from "../ui/copy";
import RecoveryFlow from "../ui/RecoveryFlow";
import { useSession } from "../ui/session";
import UnlockScreen from "../ui/UnlockScreen";
import { AuthStage, IconChevron, IconDevices, IconKey, IconPlus, IconShieldCheck } from "../ui/WardChrome";
import { enrollClient } from "./client";
import { E } from "./copy";
import { enrollMessage } from "./messages";
import { createPairing } from "@rightkit/vault-web";

type Mode = "choose" | "create" | "pair" | "recover";

/**
 * The screen for a browser with no vault. Three ways in: create a new vault, pair with a trusted device, or recover.
 * Pairing and recovery run in the enroll worker; leaving a flow is the package's, which terminates the worker and
 * discards every session.
 */
export default function EnrollScreen() {
  const [mode, setMode] = useState<Mode>("choose");
  const back = () => setMode("choose");
  if (mode === "create") return <UnlockScreen creating onBack={back} />;
  if (mode === "pair") return <PairFlow onBack={back} />;
  if (mode === "recover") return <RecoveryFlow onBack={back} />;
  return (
    <AuthStage
      footer={
        <>
          <IconShieldCheck />
          <span>{COPY.web.sessionNote}</span>
        </>
      }
    >
      <div className="rp-stack" data-testid="enroll-choose">
        <div className="rp-auth-head">
          <h1>{E.chooseTitle}</h1>
          <p className="rp-muted">{E.chooseBody}</p>
        </div>
        <div className="rp-choice-list">
          <button className="rp-choice" data-variant="primary" data-testid="enroll-create" onClick={() => setMode("create")}>
            <span className="rp-choice-icon"><IconPlus /></span>
            <span className="rp-choice-copy">
              <span className="rp-choice-title">{E.create}</span>
              <span className="rp-choice-sub">Start a fresh encrypted vault in this browser</span>
            </span>
            <IconChevron className="rp-ico-sm rp-choice-arrow" />
          </button>
          <button className="rp-choice" data-testid="enroll-pair" onClick={() => setMode("pair")}>
            <span className="rp-choice-icon"><IconDevices /></span>
            <span className="rp-choice-copy">
              <span className="rp-choice-title">{E.pair}</span>
              <span className="rp-choice-sub">Connect using a pairing invitation from Ward</span>
            </span>
            <IconChevron className="rp-ico-sm rp-choice-arrow" />
          </button>
          <button className="rp-choice" data-testid="enroll-recover" onClick={() => setMode("recover")}>
            <span className="rp-choice-icon"><IconKey /></span>
            <span className="rp-choice-copy">
              <span className="rp-choice-title">{E.recover}</span>
              <span className="rp-choice-sub">Restore access with your Recovery Kit</span>
            </span>
            <IconChevron className="rp-ico-sm rp-choice-arrow" />
          </button>
        </div>
      </div>
    </AuthStage>
  );
}

// ---------------------------------------------------------------------------------------------------------------

function PairFlow({ onBack }: { onBack: () => void }) {
  const session = useSession();
  // The typed values, the gates, polling, the finishing order and the unlock that follows are the package's.
  const [pairing] = useState(() => createPairing({ client: enrollClient, session, describe: enrollMessage }));
  const { screen, fields, ready, status, step, busy, error } = useSyncExternalStore(pairing.subscribe, pairing.getState);
  useEffect(() => pairing.watch(), [pairing]);

  const submit = (e: FormEvent) => { e.preventDefault(); void pairing.submit(); };
  const leave = () => { pairing.leave(); onBack(); };

  if (screen === "start") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={submit} data-testid="pair-start">
          <div className="rp-auth-head">
            <h1>{E.pairTitle}</h1>
            <p className="rp-muted">{E.pairBody}</p>
          </div>
          <label className="rp-field">{E.invitation}
            <input data-testid="pair-invitation" className="rp-mono" autoComplete="off" spellCheck={false} autoFocus value={fields.invitation} onChange={(ev) => pairing.set("invitation", ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" disabled={busy || !ready}>{E.start}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={leave}>{E.back}</button>
          </div>
        </form>
      </AuthStage>
    );
  }

  if (screen === "failed") {
    return (
      <AuthStage>
        <div className="rp-stack" data-testid="pair-failed">
          <h1>{E.failedTitle}</h1>
          <p className="rp-notice" data-tone="bad" role="alert">{enrollMessage({ code: status?.pair.error })}</p>
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" onClick={pairing.startOver}>{E.startOver}</button>
            <button className="rp-btn" data-variant="ghost" onClick={leave}>{E.back}</button>
          </div>
        </div>
      </AuthStage>
    );
  }

  if (screen === "compare") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={submit} data-testid="pair-compare">
          <div className="rp-auth-head">
            <h1>{E.compareTitle}</h1>
            <p className="rp-muted">{E.compareBody}</p>
          </div>
          <div className="rp-kit-box">
            <div className="rp-kit-row"><div className="rp-muted rp-small">{E.thisCode}</div><div className="rp-kit-value" data-testid="pair-code">{status?.pair.code}</div></div>
            {status?.pair.deviceId ? <div className="rp-kit-row"><div className="rp-muted rp-small">{E.thisDevice}</div><div className="rp-kit-value">{status.pair.deviceId}</div></div> : null}
          </div>
          {/* Typed, never pre-filled and never a yes/no: a person who must type the other device's code has to look at it. */}
          <label className="rp-field">{E.otherCode}
            <input data-testid="pair-typed" className="rp-mono" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={12} autoFocus value={fields.code} onChange={(ev) => pairing.set("code", ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" disabled={busy || !ready}>{E.confirm}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={leave}>{E.cancel}</button>
          </div>
        </form>
      </AuthStage>
    );
  }

  if (screen === "ready") {
    return (
      <AuthStage>
        <form className="rp-stack" onSubmit={submit} data-testid="pair-ready">
          <div className="rp-auth-head">
            <h1>{E.readyTitle}</h1>
            <p className="rp-muted">{E.readyBody}</p>
          </div>
          <label className="rp-field">{E.password}
            <input data-testid="pair-password" type="password" autoComplete="current-password" autoFocus value={fields.password} onChange={(ev) => pairing.set("password", ev.target.value)} />
          </label>
          <label className="rp-field">{E.secretKey}
            <input data-testid="pair-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={fields.secretKey} onChange={(ev) => pairing.set("secretKey", ev.target.value)} />
          </label>
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <div className="rp-row-plain">
            <button className="rp-btn rp-grow" data-variant="primary" type="submit" disabled={busy || !ready}>{E.finish}</button>
            <button className="rp-btn" data-variant="ghost" type="button" onClick={leave}>{E.cancel}</button>
          </div>
        </form>
      </AuthStage>
    );
  }

  return (
    <AuthStage>
      <div className="rp-stack" data-testid="pair-waiting">
        <h1>{E.pairTitle}</h1>
        <p className="rp-muted" role="status">{step === "waiting_offer" ? E.waitOffer : step === "waiting_draft" ? E.waitApproval : E.waitKeys}</p>
        {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
        <div><button className="rp-btn" data-variant="ghost" onClick={leave}>{E.cancel}</button></div>
      </div>
    </AuthStage>
  );
}

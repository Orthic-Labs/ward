import { useEffect, useRef, useState } from "react";
import { Button, Input, Notice } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { recoveryCopy } from "../copy/recovery";
import { useAccountForm, useUnlock, type DeviceRefusal, type UnlockError, type VaultStatus } from "@rightkit/vault-ui";
import { forgotCopy, surfacesCopy } from "../copy/surfaces";
import { vault } from "../lib/clients";
import { shell } from "../lib/shell";
import AccountForm from "./AccountForm";
import ForgotPassword from "./ForgotPassword";
import Gate from "./Gate";
import JoinView from "./JoinView";
import RestoreForm from "./RestoreForm";

const T = COPY.unlock;
const isTesterBuild = (): boolean =>
  (globalThis as { __WARD_TESTER__?: unknown }).__WARD_TESTER__ === true;
const DEVICE_WORDS: Readonly<Record<DeviceRefusal, string>> = {
  cancelled: T.deviceCancelled,
  denied: T.deviceDenied,
  invalidated: T.deviceInvalidated,
  busy: T.deviceBusy,
  unavailable: T.deviceUnavailable,
};

function errorWords(error: UnlockError): string {
  switch (error.reason) {
    case "mismatch": return T.mismatch;
    case "wrong": return T.wrong;
    case "device": return DEVICE_WORDS[error.refusal];
    case "other": return error.message;
  }
}

/** Only the tester build creates a vault here, for a made-up account; a shipped app signs in instead. */
const TESTER_ACCOUNT = "ward-dev";

/** Create or unlock. The password goes straight to the engine; @rightkit/vault-ui decides how long the field keeps it. */
export default function UnlockView({ status, onUnlocked }: { status: VaultStatus; onUnlocked: () => void }) {
  const {
    password, confirm, error, busy, deviceBusy,
    creating, deviceOffered: canDeviceUnlock, canSubmit, deviceInvalidated, joinOffered, restoreOffered,
    setPassword, setConfirm, submit, unlockWithDevice,
  } = useUnlock({ vault, status, keepTypedOnFailure: true, onUnlocked, ...(isTesterBuild() ? { accountId: TESTER_ACCOUNT } : {}) });
  const forgot = useAccountForm({ vault, open: (page) => shell?.openExternal(page), onUnlocked });
  // The refusal goes once the person types again, and the wrong password is selected to be typed over.
  const [corrected, setCorrected] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { setCorrected(false); if (error?.reason === "wrong") box.current?.select(); }, [error]);
  const way = surfacesCopy.methods[status.device_unlock?.method ?? ""];
  const [joining, setJoining] = useState(false);
  const [restoring, setRestoring] = useState(false);

  if (joining) return <JoinView onJoined={onUnlocked} onCancel={() => setJoining(false)} />;

  if (restoring) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-8" data-testid="restore-view">
        <h1 className="m-0 text-xl font-semibold">{recoveryCopy.restoreTitle}</h1>
        <RestoreForm onRestored={onUnlocked} />
        <div><Button variant="secondary" data-testid="restore-back" onClick={() => setRestoring(false)}>{recoveryCopy.back}</Button></div>
      </div>
    );
  }

  const ways = (
    <>
      <div className="wd-gate-ways">
        {joinOffered ? <Button variant="ghost" type="button" data-testid="join-link" onClick={() => setJoining(true)}>{COPY.join.link}</Button> : null}
        {restoreOffered ? <Button variant="ghost" type="button" data-testid="restore-link" onClick={() => setRestoring(true)}>{recoveryCopy.restoreLink}</Button> : null}
      </div>
      <p className="rp-faint m-0 text-xs">{T.review}</p>
    </>
  );

  // A shipped app with no vault signs in; joining a trusted device and restoring stay beside it.
  // The isolated `ward-dev` tester build injects `__WARD_TESTER__` so QA journeys can still create fresh test vaults.
  if (creating && !isTesterBuild()) return <AccountForm onUnlocked={onUnlocked} others={ways} />;

  if (forgot.step !== "start") return <ForgotPassword form={forgot} />;

  return (
    <Gate testId="unlock-gate" title={creating ? T.createTitle : T.unlockTitle} body={creating ? T.createBody : T.unlockBody} teeth={password.length} others={ways}>
      {deviceInvalidated ? <Notice tone="warn" data-testid="device-unlock-invalidated">{T.deviceInvalidated}</Notice> : null}
      <form data-testid="unlock-view" onSubmit={(e) => { e.preventDefault(); void submit(creating); }}>
        {canDeviceUnlock ? (
          <Button variant="primary" type="button" data-testid="unlock-device" disabled={busy || deviceBusy} onClick={() => void unlockWithDevice()}>
            {deviceBusy ? T.deviceUnlocking : way ? T.deviceUnlock(way) : T.deviceUnlockDefault}
          </Button>
        ) : null}
        <Input ref={box} data-testid="unlock-password" type="password" aria-label={T.password} placeholder={T.password} autoFocus={!canDeviceUnlock} autoComplete={creating ? "new-password" : "current-password"} value={password} onChange={(e) => { setCorrected(true); setPassword(e.target.value); }} />
        {creating ? <Input data-testid="unlock-confirm" type="password" aria-label={T.confirm} placeholder={T.confirm} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /> : null}
        {error && !corrected ? <Notice tone="bad" data-testid="unlock-error">{errorWords(error)}</Notice> : null}
        <Button variant={canDeviceUnlock ? "secondary" : "primary"} type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{creating ? T.create : T.unlock}</Button>
      </form>
      {creating ? null : <Button variant="ghost" type="button" data-testid="forgot-link" onClick={() => void forgot.resetPassword()}>{forgotCopy.link}</Button>}
      {canDeviceUnlock && status.device_unlock?.less_protected ? <Notice tone="info" data-testid="device-unlock-less-protected">{T.deviceLessProtected}</Notice> : null}
    </Gate>
  );
}

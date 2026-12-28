import { useState } from "react";
import { Button, Field, FormStack, Input, Notice } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { recoveryCopy } from "../copy/recovery";
import { useUnlock, type DeviceRefusal, type UnlockError, type VaultStatus } from "@rightkit/vault-ui";
import { vault } from "../lib/clients";
import { shell } from "../lib/shell";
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

/** Create or unlock. The password goes straight to the engine; @rightkit/vault-ui decides how long the field keeps it. */
export default function UnlockView({ status, onUnlocked }: { status: VaultStatus; onUnlocked: () => void }) {
  const {
    password, confirm, secretKey, needKey, error, busy, deviceBusy, kit,
    creating, deviceOffered: canDeviceUnlock, mechanism, canSubmit, deviceInvalidated, joinOffered, restoreOffered,
    setPassword, setConfirm, setSecretKey, submit, unlockWithDevice, acknowledgeKit,
  } = useUnlock({ vault, status, keepTypedOnFailure: true, onUnlocked });
  const [joining, setJoining] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const deviceUnlock = status.device_unlock;

  if (kit) {
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-8" data-testid="emergency-kit">
        <h1 className="m-0 text-xl font-semibold">{T.kitTitle}</h1>
        <p className="rp-muted m-0">{T.kitBody}</p>
        <div className="rp-panel flex flex-col gap-3 p-4">
          <div><div className="rp-muted text-xs">{T.kitAccount}</div><div className="rp-mono">{kit.account}</div></div>
          <div><div className="rp-muted text-xs">{T.secretKey}</div><div className="rp-mono break-all" data-testid="secret-key">{kit.secret_key}</div></div>
        </div>
        <div><Button variant="primary" data-testid="kit-done" onClick={acknowledgeKit}>{T.kitDone}</Button></div>
      </div>
    );
  }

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

  // Shipped Mac and Windows apps are sign-in only (no vault creation, no setup).
  // The isolated `ward-dev` tester build injects `__WARD_TESTER__` so QA journeys can still create fresh test vaults.
  if (creating && !isTesterBuild()) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 p-8" data-testid="signin-only-view">
        <h1 className="m-0 text-xl font-semibold">{T.signInTitle}</h1>
        <p className="rp-muted m-0">{T.signInBody}</p>
        <div className="flex flex-col gap-2">
          <Button variant="primary" type="button" data-testid="join-link" onClick={() => setJoining(true)}>{COPY.join.link}</Button>
          <Button variant="secondary" type="button" data-testid="restore-link" onClick={() => setRestoring(true)}>{recoveryCopy.restoreLink}</Button>
        </div>
        <p className="rp-muted m-0 text-sm">
          {T.signInNewUser}{" "}
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 underline"
            style={{ color: "inherit" }}
            data-testid="signin-web-link"
            onClick={() => void shell?.openExternal(T.signInWebUrl)}
          >
            {T.signInWebLabel}
          </button>
        </p>
        <p className="rp-faint m-0 text-xs">{T.review}</p>
      </div>
    );
  }

  return (
    <form className="mx-auto flex max-w-md flex-col gap-4 p-8" data-testid="unlock-view" onSubmit={(e) => { e.preventDefault(); void submit(creating); }}>
      <h1 className="m-0 text-xl font-semibold">{creating ? T.createTitle : T.unlockTitle}</h1>
      <p className="rp-muted m-0">{creating ? T.createBody : T.unlockBody}</p>
      {deviceInvalidated ? (
        <Notice tone="warn" data-testid="device-unlock-invalidated">{T.deviceInvalidated}</Notice>
      ) : null}
      {canDeviceUnlock ? (
        <div className="flex flex-col gap-2">
          <div>
            <Button variant="primary" type="button" data-testid="unlock-device" disabled={busy || deviceBusy} onClick={() => void unlockWithDevice()}>
              {deviceBusy ? T.deviceUnlocking : (mechanism ? T.deviceUnlock(mechanism) : T.deviceUnlockDefault)}
            </Button>
          </div>
          {deviceUnlock?.less_protected ? (
            <Notice tone="info" data-testid="device-unlock-less-protected">{T.deviceLessProtected}</Notice>
          ) : null}
        </div>
      ) : null}
      <FormStack>
        <Field label={T.password}>{(f) => (<Input {...f} data-testid="unlock-password" type="password" autoFocus={!canDeviceUnlock} autoComplete={creating ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />)}</Field>
        {creating ? (
          <Field label={T.confirm}>{(f) => (<Input {...f} data-testid="unlock-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />)}</Field>
        ) : null}
        {needKey ? (
          <Field label={T.secretKey} note={T.secretKeyNote}>{(f) => (<Input {...f} data-testid="unlock-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => setSecretKey(e.target.value)} />)}</Field>
        ) : null}
      </FormStack>
      {error ? <Notice tone="bad" data-testid="unlock-error">{errorWords(error)}</Notice> : null}
      <div><Button variant={canDeviceUnlock ? "secondary" : "primary"} type="submit" data-testid="unlock-submit" disabled={!canSubmit}>{creating ? T.create : T.unlock}</Button></div>
      {joinOffered || restoreOffered ? (
        <div className="flex flex-wrap gap-2">
          {joinOffered ? <Button variant="secondary" type="button" data-testid="join-link" onClick={() => setJoining(true)}>{COPY.join.link}</Button> : null}
          {restoreOffered ? <Button variant="secondary" type="button" data-testid="restore-link" onClick={() => setRestoring(true)}>{recoveryCopy.restoreLink}</Button> : null}
        </div>
      ) : null}
      <p className="rp-faint m-0 text-xs">{T.review}</p>
    </form>
  );
}

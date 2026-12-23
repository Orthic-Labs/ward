import { useState } from "react";
import { Button, Field, FormStack, Input, Notice } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { useUnlock, type DeviceRefusal, type UnlockError, type VaultStatus } from "@rightkit/vault-ui";
import { vault } from "../lib/clients";
import JoinView from "./JoinView";
import RestoreForm from "./RestoreForm";

const T = COPY.unlock;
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
    setPassword, setConfirm, setSecretKey, submit, unlockWithDevice, acknowledgeKit,
  } = useUnlock({ vault, status, onUnlocked });
  const [joining, setJoining] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const creating = !status.exists;
  const deviceUnlock = status.device_unlock;
  const canDeviceUnlock = !creating && deviceUnlock?.state === "enrolled";
  const mechanism = deviceUnlock?.mechanism?.trim() || "";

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
        <h1 className="m-0 text-xl font-semibold">{COPY.recovery.restoreTitle}</h1>
        <RestoreForm onRestored={onUnlocked} />
        <div><Button variant="secondary" data-testid="restore-back" onClick={() => setRestoring(false)}>{COPY.recovery.back}</Button></div>
      </div>
    );
  }

  return (
    <form className="mx-auto flex max-w-md flex-col gap-4 p-8" data-testid="unlock-view" onSubmit={(e) => { e.preventDefault(); void submit(creating); }}>
      <h1 className="m-0 text-xl font-semibold">{creating ? T.createTitle : T.unlockTitle}</h1>
      <p className="rp-muted m-0">{creating ? T.createBody : T.unlockBody}</p>
      {!creating && deviceUnlock?.state === "invalidated" ? (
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
      <div><Button variant={canDeviceUnlock ? "secondary" : "primary"} type="submit" data-testid="unlock-submit" disabled={busy || deviceBusy || password.length === 0}>{creating ? T.create : T.unlock}</Button></div>
      {creating ? <div className="flex flex-wrap gap-2"><Button variant="secondary" type="button" data-testid="join-link" onClick={() => setJoining(true)}>{COPY.join.link}</Button><Button variant="secondary" type="button" data-testid="restore-link" onClick={() => setRestoring(true)}>{COPY.recovery.restoreLink}</Button></div> : null}
      <p className="rp-faint m-0 text-xs">{T.review}</p>
    </form>
  );
}

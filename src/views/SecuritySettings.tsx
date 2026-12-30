import { useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { Button, Field, FormStack, Input, Notice, Select, SectionTitle } from "@rightkit/react-shell/react";
import { securityCopy } from "../copy/recovery";
import { useVaultGuard, deviceUnlockAction, unlockEligibility, useAccountDefaults, useDeviceUnlock, usePasswordChange, useViewGuard, type VaultStatus } from "@rightkit/vault-ui";
import { defaults, vault } from "../lib/clients";
import { shell } from "../lib/shell";
import EventsPanel from "./EventsPanel";
import KeepUnlocked from "./KeepUnlocked";
import TravelPanel from "./TravelPanel";

const T = securityCopy;

interface ShortcutState {
  chord: string;
  problem: string | null;
}

const DEVICE_WORDS = { failed: T.failed, done: (enabled: boolean) => (enabled ? T.deviceEnabledDone : T.deviceDisabledDone) };
const PASSWORD_WORDS = { failed: T.failed, mismatch: T.passwordMismatch, changed: T.passwordChanged };
const DEFAULTS_WORDS = { failed: T.failed, saved: T.defaults.saved };

/**
 * Vault security settings (RP-C75): biometric device unlock enrollment/unenrollment and master password change, then the
 * account defaults, travel mode and the owner event log. All policy and key wrapping live in the engine
 * (`rightkit-password-vault`); this view only invokes the engine commands. The typed master password is cleared from
 * state after every attempt, success or refusal, so the person retypes it to try again.
 */
export default function SecuritySettings({
  status,
  onChanged,
  onLocked,
}: {
  status: VaultStatus | undefined;
  onChanged: () => void;
  onLocked: () => void;
}) {
  const guard = useViewGuard(onLocked);
  const [{ busy: deviceBusy, notice: deviceNotice }, deviceUnlock] = useDeviceUnlock({ vault, guard, words: DEVICE_WORDS, onChanged });
  const [{ current: currentPassword, password: newPassword, confirmation: confirmPassword, busy: pwdBusy, notice: pwdNotice }, passwordChange] = usePasswordChange({ vault, guard, words: PASSWORD_WORDS, onChanged });

  const unlocked = status?.unlocked === true;
  const device = status?.device_unlock;
  const mechanism = unlockEligibility(status, { password: "", busy: false, deviceBusy: false }).mechanism || "biometrics";

  if (!unlocked) {
    return (
      <div className="flex flex-col gap-3" data-testid="security-settings-locked">
        <Notice tone="info">{T.lockedNote}</Notice>
      </div>
    );
  }

  const deviceStateText = (): string => {
    switch (device?.state) {
      case "enrolled": return T.deviceEnrolled(mechanism);
      case "available": return T.deviceAvailable(mechanism);
      case "invalidated": return T.deviceInvalidated;
      case "unavailable": return T.deviceUnavailable;
      default: return T.deviceUnsupported;
    }
  };
  const deviceAction = deviceUnlockAction(device?.state);

  return (
    <div className="flex flex-col gap-6" data-testid="security-settings">
      <KeepUnlocked status={status} onChanged={onChanged} />
      <section className="flex flex-col gap-3" data-testid="security-device-unlock">
        <SectionTitle>{T.deviceTitle}</SectionTitle>
        <p className="rp-muted m-0 text-sm">{T.deviceBody}</p>
        <p className="m-0 text-sm" data-testid="security-device-state">{deviceStateText()}</p>
        {device?.less_protected ? (
          <Notice tone="info" data-testid="security-device-less-protected">{T.deviceLessProtected}</Notice>
        ) : null}
        {deviceNotice ? <Notice tone={deviceNotice.tone} data-testid="security-device-notice">{deviceNotice.text}</Notice> : null}
        <div className="flex gap-2">
          {deviceAction === "unenroll" ? (
            <Button variant="secondary" type="button" data-testid="device-unenroll" disabled={deviceBusy} onClick={() => void deviceUnlock.toggle(false)}>
              {deviceBusy ? T.deviceWorking : T.deviceDisable}
            </Button>
          ) : deviceAction === "enroll" ? (
            <Button variant="primary" type="button" data-testid="device-enroll" disabled={deviceBusy} onClick={() => void deviceUnlock.toggle(true)}>
              {deviceBusy ? T.deviceWorking : T.deviceEnable}
            </Button>
          ) : null}
        </div>
      </section>

      <form
        className="flex flex-col gap-3"
        data-testid="security-change-password"
        onSubmit={(e) => { e.preventDefault(); void passwordChange.submit(); }}
      >
        <SectionTitle>{T.passwordTitle}</SectionTitle>
        <p className="rp-muted m-0 text-sm">{T.passwordBody}</p>
        <FormStack>
          <Field label={T.currentPassword}>{(f) => (
            <Input {...f} data-testid="change-password-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => passwordChange.setCurrent(e.target.value)} />
          )}</Field>
          <Field label={T.newPassword}>{(f) => (
            <Input {...f} data-testid="change-password-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => passwordChange.setPassword(e.target.value)} />
          )}</Field>
          <Field label={T.confirmPassword}>{(f) => (
            <Input {...f} data-testid="change-password-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => passwordChange.setConfirmation(e.target.value)} />
          )}</Field>
        </FormStack>
        {pwdNotice ? <Notice tone={pwdNotice.tone} data-testid="change-password-notice">{pwdNotice.text}</Notice> : null}
        <div>
          <Button variant="primary" type="submit" data-testid="change-password-submit" disabled={pwdBusy || !passwordChange.ready()}>
            {pwdBusy ? T.changingPassword : T.changePassword}
          </Button>
        </div>
      </form>

      <BackgroundPanel />
      <DefaultsPanel />
      <TravelPanel />
      <EventsPanel />
    </div>
  );
}

/** Open at login. The entry itself is the shell's; a login launch starts in the tray with no window. */
function BackgroundPanel() {
  const [state, setState] = useState<{ enabled: boolean; supported: boolean }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => { shell?.autostart.get().then(setState, () => setFailed(true)); }, []);
  const change = (on: boolean) => {
    setFailed(false);
    shell?.autostart.set(on).then(setState, () => setFailed(true));
  };

  return (
    <section className="flex flex-col gap-3" data-testid="background-settings">
      <SectionTitle>{T.background.title}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.background.body}</p>
      {state?.supported ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" data-testid="open-at-login" checked={state.enabled} onChange={(e) => change(e.target.checked)} />
          {T.background.atLogin}
        </label>
      ) : null}
      {failed ? <Notice tone="bad">{T.background.failed}</Notice> : null}
      <ShortcutField />
    </section>
  );
}

/** The quick access shortcut. The app process registers it and says whether it could. */
function ShortcutField() {
  const [state, setState] = useState<ShortcutState>();
  const [typed, setTyped] = useState("");
  // The app process answers each question with how things stand; a refused choice stays typed, to be corrected.
  const ask = (chord: string | null) => void emit("ward://shortcut-ask", chord === null ? {} : { chord });
  useEffect(() => {
    if (!shell) return;
    const stop = listen<ShortcutState>("ward://shortcut", ({ payload }) => {
      setState(payload);
      setTyped((typed) => (payload.problem && typed ? typed : payload.chord));
    });
    void stop.then(() => ask(null));
    return () => void stop.then((unlisten) => unlisten());
  }, []);
  if (!state) return null;
  return (
    <form className="flex flex-col gap-2" data-testid="quick-access-shortcut" onSubmit={(e) => { e.preventDefault(); ask(typed); }}>
      <Field label={T.background.shortcut}>{(f) => <Input {...f} data-testid="shortcut-chord" value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field>
      {state.problem ? <Notice tone={state.problem === "unsupported" ? "info" : "bad"}>{T.background.shortcutProblem[state.problem]}</Notice> : null}
      <div>
        <Button variant="secondary" type="submit" disabled={!typed || state.problem === "unsupported"}>{T.background.shortcutSave}</Button>
      </div>
    </form>
  );
}

/** The account defaults: the collection new items go to, and the card and identity that fill forms. */
function DefaultsPanel() {
  const guard = useVaultGuard();
  const [{ options, chosen, busy, notice }, panel] = useAccountDefaults({ vault, defaults, guard, words: DEFAULTS_WORDS });

  if (!options) {
    return (
      <section className="flex flex-col gap-3" data-testid="account-defaults">
        <SectionTitle>{T.defaults.title}</SectionTitle>
        {notice ? <Notice tone={notice.tone} data-testid="defaults-notice">{notice.text}</Notice> : <p className="rp-muted m-0 text-sm">{T.defaults.loading}</p>}
      </section>
    );
  }

  const none = { value: "", label: T.defaults.none };
  const collectionOptions = [none, ...options.collections.map((c) => ({ value: c.id, label: c.name }))];
  const cardOptions = [none, ...options.cards.map((c) => ({ value: c.id, label: c.title }))];
  const identityOptions = [none, ...options.identities.map((c) => ({ value: c.id, label: c.title }))];

  return (
    <section className="flex flex-col gap-3" data-testid="account-defaults">
      <SectionTitle>{T.defaults.title}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.defaults.body}</p>
      {notice ? <Notice tone={notice.tone} data-testid="defaults-notice">{notice.text}</Notice> : null}
      <FormStack>
        <Field label={T.defaults.collection}>{(f) => (
          <Select {...f} data-testid="defaults-collection" label={T.defaults.collection} value={chosen.collection} options={collectionOptions} onChange={(value) => panel.choose("collection", value)} />
        )}</Field>
        <Field label={T.defaults.card}>{(f) => (
          <Select {...f} data-testid="defaults-card" label={T.defaults.card} value={chosen.card} options={cardOptions} onChange={(value) => panel.choose("card", value)} />
        )}</Field>
        <Field label={T.defaults.identity}>{(f) => (
          <Select {...f} data-testid="defaults-identity" label={T.defaults.identity} value={chosen.identity} options={identityOptions} onChange={(value) => panel.choose("identity", value)} />
        )}</Field>
      </FormStack>
      <div>
        <Button variant="secondary" data-testid="defaults-save" disabled={busy} onClick={() => void panel.save()}>{busy ? T.defaults.saving : T.defaults.save}</Button>
      </div>
    </section>
  );
}

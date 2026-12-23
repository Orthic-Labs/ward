import { useEffect, useState } from "react";
import { Button, Field, FormStack, Input, Notice, Select, SectionTitle } from "@rightkit/react-shell/react";
import { securityCopy } from "../copy/recovery";
import { isLocked, type Collection, type VaultStatus } from "@rightkit/vault-ui";
import { defaults, vault } from "../lib/clients";
import { errorText, useVaultGuard } from "../lib/session";
import EventsPanel from "./EventsPanel";
import TravelPanel from "./TravelPanel";

const T = securityCopy;

type Note = { tone: "info" | "bad"; text: string };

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
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceNotice, setDeviceNotice] = useState<Note | undefined>();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdNotice, setPwdNotice] = useState<Note | undefined>();

  const unlocked = status?.unlocked === true;
  const device = status?.device_unlock;
  const mechanism = device?.mechanism?.trim() || "biometrics";

  if (!unlocked) {
    return (
      <div className="flex flex-col gap-3" data-testid="security-settings-locked">
        <Notice tone="info">{T.lockedNote}</Notice>
      </div>
    );
  }

  const toggleDevice = async (enable: boolean) => {
    setDeviceBusy(true);
    setDeviceNotice(undefined);
    try {
      await (enable ? vault.enrollDevice() : vault.unenrollDevice());
      setDeviceNotice({ tone: "info", text: enable ? T.deviceEnabledDone : T.deviceDisabledDone });
      onChanged();
    } catch (e) {
      if (isLocked(e)) { onLocked(); return; }
      setDeviceNotice({ tone: "bad", text: errorText(e) || T.failed });
    } finally {
      setDeviceBusy(false);
    }
  };

  const changePassword = async () => {
    setPwdNotice(undefined);
    if (newPassword !== confirmPassword) {
      setNewPassword("");
      setConfirmPassword("");
      setPwdNotice({ tone: "bad", text: T.passwordMismatch });
      return;
    }
    setPwdBusy(true);
    try {
      await vault.changePassword(newPassword);
      setPwdNotice({ tone: "info", text: T.passwordChanged });
      onChanged();
    } catch (e) {
      if (isLocked(e)) { onLocked(); return; }
      setPwdNotice({ tone: "bad", text: errorText(e) || T.failed });
    } finally {
      // The typed passwords leave state on success and on refusal alike.
      setNewPassword("");
      setConfirmPassword("");
      setPwdBusy(false);
    }
  };

  const deviceStateText = (): string => {
    switch (device?.state) {
      case "enrolled": return T.deviceEnrolled(mechanism);
      case "available": return T.deviceAvailable(mechanism);
      case "invalidated": return T.deviceInvalidated;
      case "unavailable": return T.deviceUnavailable;
      default: return T.deviceUnsupported;
    }
  };

  return (
    <div className="flex flex-col gap-6" data-testid="security-settings">
      <section className="flex flex-col gap-3" data-testid="security-device-unlock">
        <SectionTitle>{T.deviceTitle}</SectionTitle>
        <p className="rp-muted m-0 text-sm">{T.deviceBody}</p>
        <p className="m-0 text-sm" data-testid="security-device-state">{deviceStateText()}</p>
        {device?.less_protected ? (
          <Notice tone="info" data-testid="security-device-less-protected">{T.deviceLessProtected}</Notice>
        ) : null}
        {deviceNotice ? <Notice tone={deviceNotice.tone} data-testid="security-device-notice">{deviceNotice.text}</Notice> : null}
        <div className="flex gap-2">
          {device?.state === "enrolled" ? (
            <Button variant="secondary" type="button" data-testid="device-unenroll" disabled={deviceBusy} onClick={() => void toggleDevice(false)}>
              {deviceBusy ? T.deviceWorking : T.deviceDisable}
            </Button>
          ) : device?.state === "available" || device?.state === "invalidated" ? (
            <Button variant="primary" type="button" data-testid="device-enroll" disabled={deviceBusy} onClick={() => void toggleDevice(true)}>
              {deviceBusy ? T.deviceWorking : T.deviceEnable}
            </Button>
          ) : null}
        </div>
      </section>

      <form
        className="flex flex-col gap-3"
        data-testid="security-change-password"
        onSubmit={(e) => { e.preventDefault(); void changePassword(); }}
      >
        <SectionTitle>{T.passwordTitle}</SectionTitle>
        <p className="rp-muted m-0 text-sm">{T.passwordBody}</p>
        <FormStack>
          <Field label={T.newPassword}>{(f) => (
            <Input {...f} data-testid="change-password-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          )}</Field>
          <Field label={T.confirmPassword}>{(f) => (
            <Input {...f} data-testid="change-password-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          )}</Field>
        </FormStack>
        {pwdNotice ? <Notice tone={pwdNotice.tone} data-testid="change-password-notice">{pwdNotice.text}</Notice> : null}
        <div>
          <Button variant="primary" type="submit" data-testid="change-password-submit" disabled={pwdBusy || newPassword.length === 0 || confirmPassword.length === 0}>
            {pwdBusy ? T.changingPassword : T.changePassword}
          </Button>
        </div>
      </form>

      <DefaultsPanel />
      <TravelPanel />
      <EventsPanel />
    </div>
  );
}

/** The account defaults: the collection new items go to, and the card and identity that fill forms. */
function DefaultsPanel() {
  const guard = useVaultGuard();
  const [options, setOptions] = useState<{ collections: Collection[]; cards: { id: string; title: string }[]; identities: { id: string; title: string }[] } | undefined>();
  const [collection, setCollection] = useState("");
  const [card, setCard] = useState("");
  const [identity, setIdentity] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Note | undefined>();
  useEffect(() => {
    let live = true;
    const fail = (m: string) => setNotice({ tone: "bad", text: m || T.failed });
    void (async () => {
      const collections = await guard(() => vault.collections(), fail);
      const items = await guard(() => vault.list(), fail);
      const current = await guard(() => defaults.get(), fail);
      if (!live || !collections || !items || !current) return;
      setOptions({
        collections,
        cards: items.filter((i) => i.kind === "card").map((i) => ({ id: i.id, title: i.title })),
        identities: items.filter((i) => i.kind === "identity").map((i) => ({ id: i.id, title: i.title })),
      });
      setCollection(current.collection ?? "");
      setCard(current.card ?? "");
      setIdentity(current.identity ?? "");
    })();
    return () => { live = false; };
  }, [guard]);

  const save = async () => {
    setBusy(true); setNotice(undefined);
    const next = await guard(
      () => defaults.set({ collection: collection || undefined, card: card || undefined, identity: identity || undefined }),
      (m) => setNotice({ tone: "bad", text: m || T.failed }),
    );
    setBusy(false);
    if (next) {
      setCollection(next.collection ?? "");
      setCard(next.card ?? "");
      setIdentity(next.identity ?? "");
      setNotice({ tone: "info", text: T.defaults.saved });
    }
  };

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
          <Select {...f} data-testid="defaults-collection" label={T.defaults.collection} value={collection} options={collectionOptions} onChange={setCollection} />
        )}</Field>
        <Field label={T.defaults.card}>{(f) => (
          <Select {...f} data-testid="defaults-card" label={T.defaults.card} value={card} options={cardOptions} onChange={setCard} />
        )}</Field>
        <Field label={T.defaults.identity}>{(f) => (
          <Select {...f} data-testid="defaults-identity" label={T.defaults.identity} value={identity} options={identityOptions} onChange={setIdentity} />
        )}</Field>
      </FormStack>
      <div>
        <Button variant="secondary" data-testid="defaults-save" disabled={busy} onClick={() => void save()}>{busy ? T.defaults.saving : T.defaults.save}</Button>
      </div>
    </section>
  );
}

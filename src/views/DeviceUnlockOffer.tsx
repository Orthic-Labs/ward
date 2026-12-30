import { useEffect, useState } from "react";
import { Button, Notice } from "@rightkit/react-shell/react";
import { deviceUnlockAction, unlockEligibility, useDeviceUnlock, useViewGuard, type VaultStatus } from "@rightkit/vault-ui";
import { securityCopy as T } from "../copy/recovery";
import { surfacesCopy } from "../copy/surfaces";
import { vault } from "../lib/clients";
import { settings } from "../lib/services";

/** Kept in the app's settings: the person has said not now. */
const CLOSED = "deviceUnlockOfferClosed";
const WORDS = { failed: T.failed, done: (enabled: boolean) => (enabled ? T.deviceEnabledDone : T.deviceDisabledDone) };

/** Over the items until Touch ID or Windows Hello is on or the person has said not now. Settings, Security has it too. */
export default function DeviceUnlockOffer({ status, onChanged, onLocked }: { status: VaultStatus | undefined; onChanged: () => void; onLocked: () => void }) {
  const guard = useViewGuard(onLocked);
  const [{ busy, notice }, deviceUnlock] = useDeviceUnlock({ vault, guard, words: WORDS, onChanged });
  // Nothing is offered before the answer is known.
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    settings.load().then((s) => setClosed(s.values[CLOSED] === true), () => undefined);
  }, []);
  if (closed || !status?.unlocked || deviceUnlockAction(status.device_unlock?.state) !== "enroll") return null;
  const { mechanism } = unlockEligibility(status, { password: "", busy: false, deviceBusy: false });
  return (
    <div className="rp-panel m-3 flex flex-wrap items-center gap-3 p-3" data-testid="device-unlock-offer">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{T.offerTitle(surfacesCopy.methods[status.device_unlock?.method ?? ""] ?? (mechanism || T.deviceTitle))}</div>
        <div className="rp-muted text-sm">{T.offerBody}</div>
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      </div>
      <Button variant="primary" size="sm" data-testid="device-unlock-on" disabled={busy} onClick={() => void deviceUnlock.toggle(true)}>{T.offerOn}</Button>
      <Button variant="ghost" size="sm" data-testid="device-unlock-later" onClick={() => { setClosed(true); void settings.patch({ [CLOSED]: true }).catch(() => undefined); }}>{T.offerLater}</Button>
    </div>
  );
}

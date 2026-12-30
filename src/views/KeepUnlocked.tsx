import { useState } from "react";
import { Checkbox, Notice, SectionTitle } from "@rightkit/react-shell/react";
import type { KeepUnlocked as Kept, VaultStatus } from "@rightkit/vault-ui";
import { surfacesCopy as T } from "../copy/surfaces";
import { vault } from "../lib/clients";

/** The app and the browser extension, each kept unlocked or not. Off until somebody turns it on. */
export default function KeepUnlocked({ status, onChanged }: { status: VaultStatus | undefined; onChanged: () => void }) {
  const [failed, setFailed] = useState(false);
  const kept = status?.keep_unlocked;
  if (!kept) return null;
  const set = (surface: keyof Kept, on: boolean): void => {
    setFailed(false);
    void vault.setKeepUnlocked(surface, on).then(onChanged, () => setFailed(true));
  };
  return (
    <section className="flex flex-col gap-3" data-testid="security-keep-unlocked">
      <SectionTitle>{T.keepTitle}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.keepBody}</p>
      <div data-testid="keep-window"><Checkbox label={T.keepWindow} checked={kept.window} onChange={(on) => set("window", on)} /></div>
      <div data-testid="keep-extension"><Checkbox label={T.keepExtension} checked={kept.extension} onChange={(on) => set("extension", on)} /></div>
      <p className="rp-faint m-0 text-sm">{T.keepNote}</p>
      {failed ? <Notice tone="bad">{T.keepFailed}</Notice> : null}
    </section>
  );
}

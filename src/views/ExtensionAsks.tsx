import { useState } from "react";
import { Button, Input, Notice } from "@rightkit/react-shell/react";
import type { ExtensionApproval, ExtensionRequest, VaultStatus } from "@rightkit/vault-ui";
import { surfacesCopy as T } from "../copy/surfaces";
import { vault } from "../lib/clients";
import Gate from "./Gate";

const browserName = (id: string): string => T.browsers[id] ?? id;

/** The master password for a locked browser extension. It opens that extension and nothing else. */
function UnlockExtension({ ask, onDone }: { ask: ExtensionRequest; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const submit = async (): Promise<void> => {
    const typed = password;
    setPassword("");
    setBusy(true);
    setFailed(false);
    await vault.extensionUnlock(ask.request, typed).then(onDone, () => setFailed(true));
    setBusy(false);
  };
  return (
    <Gate testId="extension-unlock" title={T.askTitle(browserName(ask.browser))} body={T.askBody(ask.code)} teeth={password.length}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Input data-testid="extension-password" type="password" aria-label={T.password} placeholder={T.password} autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {failed ? <Notice tone="bad" data-testid="extension-unlock-error">{T.askWrong}</Notice> : null}
        <Button variant="primary" type="submit" data-testid="extension-unlock-submit" disabled={busy || password === ""}>{T.askSubmit}</Button>
      </form>
      <Button variant="ghost" data-testid="extension-unlock-refuse" onClick={() => void vault.extensionRefuse(ask.request).finally(onDone)}>{T.askRefuse}</Button>
    </Gate>
  );
}

/** One fill the open extension waits for while this window is locked. Nothing of the vault is shown. */
function AllowFill({ ask, onDone }: { ask: ExtensionApproval; onDone: () => void }) {
  const decide = (approve: boolean): void => { void vault.extensionDecide(ask.request, approve).finally(onDone); };
  return (
    <Gate testId="extension-allow" title={T.allowTitle(T.allowKinds[ask.kind] ?? ask.kind, ask.site)} body={T.allowBody(browserName(ask.browser))}>
      <Button variant="primary" data-testid="extension-allow-yes" onClick={() => decide(true)}>{T.allow}</Button>
      <Button variant="secondary" data-testid="extension-allow-no" onClick={() => decide(false)}>{T.deny}</Button>
    </Gate>
  );
}

/** The request that is shown next, if a browser waits. */
export const waitingAsk = (status: VaultStatus | undefined): ExtensionRequest | ExtensionApproval | undefined => status?.extension_requests?.[0] ?? status?.extension_approvals?.[0];

/** What a browser extension waits for here, the oldest first, or nothing. */
export default function ExtensionAsks({ status, onDone }: { status: VaultStatus | undefined; onDone: () => void }) {
  const unlock = status?.extension_requests?.[0];
  const allow = status?.extension_approvals?.[0];
  if (unlock) return <UnlockExtension key={unlock.request} ask={unlock} onDone={onDone} />;
  if (allow) return <AllowFill key={allow.request} ask={allow} onDone={onDone} />;
  return null;
}

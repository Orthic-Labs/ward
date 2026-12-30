import type { ReactNode } from "react";
import { Button, Input, Notice } from "@rightkit/react-shell/react";
import { useAccountForm } from "@rightkit/vault-ui";
import { COPY } from "../copy";
import { vault } from "../lib/clients";
import { shell } from "../lib/shell";
import Gate from "./Gate";

const T = COPY.account;

/** The words for a refusal the engine gave. */
const refusalWords = (code: string): string => (T.refusals as Readonly<Record<string, string | undefined>>)[code] ?? T.failed;

/** A computer with no vault: the website in the person's own browser first, then the master password here. */
export default function AccountForm({ onUnlocked, others }: { onUnlocked: () => void; others: ReactNode }) {
  const { password, step, refusal, type, start, cancel, open } = useAccountForm({ vault, open: (page) => shell?.openExternal(page), onUnlocked });
  const problem = refusal ? <Notice tone="bad" data-testid="account-refusal">{refusalWords(refusal)}</Notice> : null;

  if (step === "start") {
    return (
      <Gate testId="signin-only-view" title={T.title} body={T.body} others={others}>
        {problem}
        <Button variant="primary" type="button" data-testid="account-new" autoFocus onClick={() => void start(true)}>{T.getStarted}</Button>
        <Button variant="secondary" type="button" data-testid="account-sign-in" onClick={() => void start()}>{T.signIn}</Button>
      </Gate>
    );
  }
  if (step === "browser") {
    return (
      <Gate testId="account-waiting" title={T.waitingTitle} body={T.waitingBody}>
        <Button variant="secondary" type="button" data-testid="account-again" onClick={() => void start()}>{T.openAgain}</Button>
        <Button variant="ghost" type="button" data-testid="account-cancel" onClick={cancel}>{T.cancel}</Button>
      </Gate>
    );
  }
  const opening = step === "opening";
  return (
    <Gate testId="account-open" title={opening ? T.openingTitle : T.openTitle} body={opening ? T.openingBody : T.openBody} teeth={password.length}>
      <form data-testid="account-form" onSubmit={(e) => { e.preventDefault(); void open(); }}>
        <Input data-testid="account-master" type="password" aria-label={COPY.unlock.password} placeholder={COPY.unlock.password} autoFocus autoComplete="current-password" readOnly={opening} value={password} onChange={(e) => type(e.target.value)} />
        {problem}
        <Button variant="primary" type="submit" data-testid="account-submit" disabled={!password || opening}>{COPY.unlock.unlock}</Button>
      </form>
      <Button variant="ghost" type="button" data-testid="account-cancel" disabled={opening} onClick={cancel}>{T.otherAccount}</Button>
    </Gate>
  );
}

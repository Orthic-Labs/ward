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

/** A computer with no vault: the master password here, the account in the person's own browser. */
export default function AccountForm({ onUnlocked, others }: { onUnlocked: () => void; others: ReactNode }) {
  const open = (page: string) => shell?.openExternal(page);
  const { password, step, refusal, type, signIn } = useAccountForm({ vault, open, onUnlocked });
  const waiting = step === "browser";
  return (
    <Gate testId="signin-only-view" title={waiting ? T.waitingTitle : T.title} body={waiting ? T.waitingBody : T.body} teeth={password.length} others={others}>
      <form data-testid="account-form" onSubmit={(e) => { e.preventDefault(); if (password) void signIn(); }}>
        <Input data-testid="account-master" type="password" aria-label={COPY.unlock.password} placeholder={COPY.unlock.password} autoFocus autoComplete="current-password" readOnly={waiting} value={password} onChange={(e) => type(e.target.value)} />
        {refusal ? <Notice tone="bad" data-testid="account-refusal">{refusalWords(refusal)}</Notice> : null}
        <Button variant="primary" type="submit" data-testid="account-submit" disabled={!password}>{waiting ? T.openAgain : T.signIn}</Button>
      </form>
      <p className="rp-muted m-0 text-sm">{T.newHere} <button type="button" className="wd-link" data-testid="account-new" onClick={() => void open(T.site)}>{T.create}</button></p>
    </Gate>
  );
}

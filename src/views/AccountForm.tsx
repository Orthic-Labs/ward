import { useState } from "react";
import { Button, Field, FormStack, Input, Notice } from "@rightkit/react-shell/react";
import { useAccountForm } from "@rightkit/vault-ui";
import { COPY } from "../copy";
import { vault } from "../lib/clients";

const T = COPY.account;

/** The words for a refusal the engine gave. */
const refusalWords = (code: string): string => (T.refusals as Readonly<Record<string, string | undefined>>)[code] ?? T.failed;

/** A computer with no vault: sign in with the account and the master password, or make a new account and vault. */
export default function AccountForm({ onUnlocked }: { onUnlocked: () => void }) {
  const [making, setMaking] = useState(false);
  const account = useAccountForm({ vault, onUnlocked });
  const { email, accountPassword, password, confirm, code, codeWanted, refusal, busy, type } = account;
  const ready = Boolean(email && accountPassword && password && (!making || confirm)) && !busy;
  return (
    <form data-testid="account-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void (making ? account.create() : account.signIn()); }}>
      <FormStack>
        <Field label={T.email}>{(f) => <Input {...f} data-testid="account-email" type="email" autoFocus autoComplete="username" value={email} onChange={(e) => type("email", e.target.value)} />}</Field>
        <Field label={T.accountPassword}>{(f) => <Input {...f} data-testid="account-password" type="password" autoComplete={making ? "new-password" : "current-password"} value={accountPassword} onChange={(e) => type("accountPassword", e.target.value)} />}</Field>
        <Field label={COPY.unlock.password}>{(f) => <Input {...f} data-testid="account-master" type="password" autoComplete={making ? "new-password" : "current-password"} value={password} onChange={(e) => type("password", e.target.value)} />}</Field>
        {making ? <Field label={COPY.unlock.confirm}>{(f) => <Input {...f} data-testid="account-master-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => type("confirm", e.target.value)} />}</Field> : null}
        {codeWanted ? <Field label={T.code}>{(f) => <Input {...f} data-testid="account-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => type("code", e.target.value)} />}</Field> : null}
      </FormStack>
      {making ? <p className="rp-muted m-0 text-sm">{T.twoPasswords}</p> : null}
      {refusal ? <Notice tone="bad" data-testid="account-error">{refusalWords(refusal)}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" type="submit" data-testid="account-submit" disabled={!ready}>{busy ? T.working : making ? T.create : T.signIn}</Button>
        <Button variant="secondary" type="button" data-testid="account-switch" disabled={busy} onClick={() => setMaking(!making)}>{making ? T.haveAccount : T.newAccount}</Button>
      </div>
    </form>
  );
}

import { Button, Input, Notice } from "@rightkit/react-shell/react";
import type { useAccountForm } from "@rightkit/vault-ui";
import { COPY } from "../copy";
import { forgotCopy as T } from "../copy/surfaces";
import Gate from "./Gate";

const WORDS: Readonly<Record<string, string | undefined>> = { ...COPY.account.refusals, ...T.refusals };

/** After "Forgot master password?": the website's reset, signing in there, and the new password for the vault here. */
export default function ForgotPassword({ form }: { form: ReturnType<typeof useAccountForm> }) {
  const { password, step, refusal, type, resetPassword, haveNewPassword, cancel, open } = form;
  const problem = refusal ? <Notice tone="bad" data-testid="forgot-refusal">{WORDS[refusal] ?? COPY.account.failed}</Notice> : null;
  const leave = (disabled = false) => <Button variant="ghost" type="button" data-testid="forgot-cancel" disabled={disabled} onClick={cancel}>{COPY.account.cancel}</Button>;

  if (step === "browser") {
    return (
      <Gate testId="forgot-waiting" title={COPY.account.waitingTitle} body={COPY.account.waitingBody}>
        <Button variant="secondary" type="button" data-testid="forgot-again" onClick={() => void haveNewPassword()}>{COPY.account.openAgain}</Button>
        {leave()}
      </Gate>
    );
  }
  if (step === "password" || step === "opening") {
    const opening = step === "opening";
    return (
      <Gate testId="forgot-open" title={opening ? COPY.account.openingTitle : T.openTitle} body={T.openBody} teeth={password.length}>
        <form data-testid="forgot-form" onSubmit={(e) => { e.preventDefault(); void open(); }}>
          <Input data-testid="forgot-password" type="password" aria-label={COPY.unlock.password} placeholder={COPY.unlock.password} autoFocus autoComplete="current-password" readOnly={opening} value={password} onChange={(e) => type(e.target.value)} />
          {problem}
          <Button variant="primary" type="submit" data-testid="forgot-submit" disabled={!password || opening}>{COPY.unlock.unlock}</Button>
        </form>
        {leave(opening)}
      </Gate>
    );
  }
  return (
    <Gate testId="forgot-reset" title={T.resetTitle} body={T.resetBody}>
      {problem}
      <Button variant="primary" type="button" data-testid="forgot-have-new" autoFocus onClick={() => void haveNewPassword()}>{T.haveNew}</Button>
      <Button variant="secondary" type="button" data-testid="forgot-reset-again" onClick={() => void resetPassword()}>{COPY.account.openAgain}</Button>
      {leave()}
    </Gate>
  );
}

import { Button, Field, FormStack, Input, Notice, Textarea } from "@rightkit/react-shell/react";
import { useJoin, type PairingReason } from "@rightkit/vault-ui";
import { sync } from "../lib/clients";
import { COPY } from "../copy";
import { copyText } from "../lib/clipboard";
import { errorText } from "../lib/session";

const T = COPY.join;

/** The words for each reason a refusal ends or stalls the join. Reasons without words here show the engine's message. */
const REASON_TEXT: Partial<Record<PairingReason, string>> = {
  burned: T.burned,
  unknown: T.unknown,
  expired: T.expired,
  vault_exists: T.vaultExists,
  mismatch: T.mismatch,
  wrong_password: T.wrong,
};

/**
 * Joining an existing account from a new device, before any vault exists here. Either the sync server carries the
 * messages (the other device shows an invitation) or the person carries them by hand, and the person compares a
 * six-digit code. The engine holds every key and does every check; this view carries public messages, the password and
 * the Secret Key, and drops the last two as soon as the call returns.
 */
export default function JoinView({ onJoined, onCancel }: { onJoined: () => void; onCancel: () => void }) {
  const [state, join] = useJoin({
    sync,
    words: { notJson: T.notJson, refusal: (reason, error) => REASON_TEXT[reason] ?? (errorText(error) || T.failed) },
    copyText,
    onJoined,
  });
  const { step, relayed, invitation, account, host, token, input, typed, out, code, password, secretKey, busy, notice, copied } = state;
  const { reset } = join;
  const setInvitation = (value: string) => join.type("invitation", value);
  const setAccount = (value: string) => join.type("account", value);
  const setHost = (value: string) => join.type("host", value);
  const setToken = (value: string) => join.type("token", value);
  const setInput = (value: string) => join.type("input", value);
  const setTyped = (value: string) => join.type("typed", value);
  const setPassword = (value: string) => join.type("password", value);
  const setSecretKey = (value: string) => join.type("secretKey", value);
  const begin = () => void join.begin();
  const offer = () => void join.offer();
  const confirm = () => void join.confirm();
  const draft = () => void join.draft();
  const bundle = () => void join.bundle();
  const open = () => void join.open();
  const copy = () => void join.copy();

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 p-8" data-testid="join-view" data-step={step}>
      <h1 className="m-0 text-xl font-semibold">{T.title}</h1>
      <p className="rp-muted m-0">{T.intro}</p>
      {notice ? <Notice tone="bad" data-testid="join-notice">{notice}</Notice> : null}

      {step === "start" ? (
        <FormStack>
          <Field label={T.invitation} note={T.invitationNote}>{(f) => (<Textarea {...f} data-testid="join-invitation" className="rp-mono" rows={2} spellCheck={false} value={invitation} onChange={(e) => setInvitation(e.target.value)} />)}</Field>
          {invitation.trim() === "" ? (
            <Field label={T.account} note={T.accountNote}>{(f) => (<Input {...f} data-testid="join-account" className="rp-mono" autoComplete="off" spellCheck={false} value={account} onChange={(e) => setAccount(e.target.value)} />)}</Field>
          ) : null}
          <Field label={T.host} note={T.hostNote}>{(f) => (<Input {...f} data-testid="join-host" className="rp-mono" autoComplete="off" spellCheck={false} value={host} onChange={(e) => setHost(e.target.value)} />)}</Field>
          <Field label={T.token} note={T.tokenNote}>{(f) => (<Input {...f} data-testid="join-token" className="rp-mono" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />)}</Field>
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="join-back" onClick={onCancel}>{T.back}</Button>
            <Button variant="primary" data-testid="join-begin" disabled={busy || (invitation.trim() === "" && account.trim() === "")} onClick={begin}>{T.begin}</Button>
          </div>
        </FormStack>
      ) : null}

      {step === "request" ? (
        <FormStack>
          <p className="m-0">{T.stepRequest}</p>
          <Field label={T.request}>{(f) => (<Textarea {...f} data-testid="join-request" className="rp-mono" rows={3} readOnly spellCheck={false} value={out} />)}</Field>
          <div><Button variant="secondary" data-testid="join-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button></div>
          <p className="m-0">{T.stepOffer}</p>
          <Field label={T.offer}>{(f) => (<Textarea {...f} data-testid="join-offer" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button>
            <Button variant="primary" data-testid="join-offer-next" disabled={busy || input.trim() === ""} onClick={offer}>{T.continue}</Button>
          </div>
        </FormStack>
      ) : null}

      {step === "offer" ? (
        <FormStack>
          <p className="m-0" role="status" aria-live="polite" data-testid="join-waiting">{T.waitingOffer}</p>
          <div><Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button></div>
        </FormStack>
      ) : null}

      {step === "code" ? (
        <FormStack>
          <p className="m-0">{T.stepCode}</p>
          <div>
            <div className="rp-muted text-xs">{T.code}</div>
            <div className="rp-mono text-2xl font-semibold" data-testid="join-code" aria-label={`${T.code}: ${code.split("").join(" ")}`}>{code}</div>
          </div>
          <Notice tone="info">{T.codeNote}</Notice>
          {!relayed ? (
            <>
              <p className="m-0">{T.stepReveal}</p>
              <Field label={T.reveal}>{(f) => (<Textarea {...f} data-testid="join-reveal" className="rp-mono" rows={2} readOnly spellCheck={false} value={out} />)}</Field>
              <div><Button variant="secondary" data-testid="join-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button></div>
            </>
          ) : null}
          <Field label={T.typed}>{(f) => (<Input {...f} data-testid="join-typed" className="rp-mono" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />)}</Field>
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button>
            <Button variant="primary" data-testid="join-check" disabled={busy || typed.trim() === ""} onClick={confirm}>{T.check}</Button>
          </div>
        </FormStack>
      ) : null}

      {step === "draft" ? (
        relayed ? (
          <FormStack>
            <p className="m-0" role="status" aria-live="polite" data-testid="join-waiting">{T.waitingDraft}</p>
            <div><Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button></div>
          </FormStack>
        ) : (
          <FormStack>
            <p className="m-0">{T.stepDraft}</p>
            <Field label={T.draft}>{(f) => (<Textarea {...f} data-testid="join-draft" className="rp-mono" rows={3} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="join-draft-next" disabled={busy || input.trim() === ""} onClick={draft}>{T.continue}</Button>
            </div>
          </FormStack>
        )
      ) : null}

      {step === "signature" ? (
        <FormStack>
          <p className="m-0">{T.stepSignature}</p>
          <Field label={T.signature}>{(f) => (<Textarea {...f} data-testid="join-signature" className="rp-mono" rows={2} readOnly spellCheck={false} value={out} />)}</Field>
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="join-copy" onClick={copy}>{copied ? T.copied : T.copy}</Button>
            <Button variant="primary" data-testid="join-signature-next" onClick={join.signed}>{T.continue}</Button>
          </div>
        </FormStack>
      ) : null}

      {step === "bundle" ? (
        relayed ? (
          <FormStack>
            <p className="m-0" role="status" aria-live="polite" data-testid="join-waiting">{T.waitingBundle}</p>
            <div><Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button></div>
          </FormStack>
        ) : (
          <FormStack>
            <p className="m-0">{T.stepBundle}</p>
            <Field label={T.bundle}>{(f) => (<Textarea {...f} data-testid="join-bundle" className="rp-mono" rows={4} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} />)}</Field>
            <div className="flex gap-2">
              <Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button>
              <Button variant="primary" data-testid="join-bundle-next" disabled={busy || input.trim() === ""} onClick={bundle}>{T.continue}</Button>
            </div>
          </FormStack>
        )
      ) : null}

      {step === "password" ? (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); open(); }}>
          <p className="m-0">{T.stepPassword}</p>
          <FormStack>
            <Field label={T.password}>{(f) => (<Input {...f} data-testid="join-password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />)}</Field>
            <Field label={T.secretKey}>{(f) => (<Input {...f} data-testid="join-secret-key" className="rp-mono" autoComplete="off" spellCheck={false} value={secretKey} onChange={(e) => setSecretKey(e.target.value)} />)}</Field>
          </FormStack>
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="join-cancel" onClick={reset}>{T.cancel}</Button>
            <Button variant="primary" type="submit" data-testid="join-open" disabled={busy || password.length === 0 || secretKey.trim() === ""}>{T.open}</Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

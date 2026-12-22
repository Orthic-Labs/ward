import { useCallback, useEffect, useState } from "react";
import { Button, Field, FormStack, Input, Notice, Textarea } from "@rightkit/react-shell/react";
import { classifyPairingError, joinNext, joinPolls, parseBundle, parseMessage, wireText, type PairingReason, type JoinStep, EngineError } from "@rightkit/vault-ui";
import { sync } from "../lib/clients";
import { COPY } from "../copy";
import { copyText } from "../lib/clipboard";
import { errorText } from "../lib/session";

const T = COPY.join;

/** How often the engine is asked for the approving device's next message while the sync server carries the join. */
export const JOIN_POLL_MS = 2_000;

/** The words for each reason a refusal ends or stalls the join. Reasons without words here show the engine's message. */
const REASON_TEXT: Partial<Record<PairingReason, string>> = {
  burned: T.burned,
  unknown: T.unknown,
  expired: T.expired,
  vault_exists: T.vaultExists,
  mismatch: T.mismatch,
  wrong_password: T.wrong,
};

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Joining an existing account from a new device, before any vault exists here. Either the sync server carries the
 * messages (the other device shows an invitation) or the person carries them by hand, and the person compares a
 * six-digit code. The engine holds every key and does every check; this view carries public messages, the password and
 * the Secret Key, and drops the last two as soon as the call returns.
 */
export default function JoinView({ onJoined, onCancel }: { onJoined: () => void; onCancel: () => void }) {
  const [step, setStep] = useState<JoinStep>("start");
  const [session, setSession] = useState("");
  const [relayed, setRelayed] = useState(false);
  const [invitation, setInvitation] = useState("");
  const [account, setAccount] = useState("");
  const [host, setHost] = useState("");
  const [token, setToken] = useState("");
  const [input, setInput] = useState("");
  const [typed, setTyped] = useState("");
  const [out, setOut] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);

  const reset = useCallback(() => {
    setStep("start"); setSession(""); setRelayed(false); setInput(""); setTyped(""); setOut(""); setCode("");
    setPassword(""); setSecretKey(""); setToken(""); setNotice(""); setCopied(false);
  }, []);

  /** A refusal that ends the join sends the person back to the start with the reason. */
  const failure = useCallback((e: unknown) => {
    const { ends, reason } = classifyPairingError(e instanceof EngineError ? e.code : "", messageOf(e));
    if (ends) reset();
    setNotice(REASON_TEXT[reason] ?? (errorText(e) || T.failed));
  }, [reset]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true); setNotice("");
    try { await work(); } catch (e) { failure(e); } finally { setBusy(false); }
  };

  // Through the sync server the engine does the sending: these steps only ask it whether the approving device's next
  // message has arrived.
  const polled = joinPolls(step, relayed);
  useEffect(() => {
    if (!polled || !session) return undefined;
    let live = true;
    // One question at a time: one still on its way when the join moves on would be told it is no longer open.
    let asking = false;
    const advance = (event: "offer" | "drafted" | "bundled") => {
      const to = joinNext(step, relayed, event);
      if (live && to) { live = to === step; setNotice(""); setStep(to); }
    };
    const tick = async () => {
      if (asking || !live) return;
      asking = true;
      try {
        if (polled === "offer") {
          const r = await sync.join.offer(session);
          if (live && !r.pending && r.code) { setCode(r.code); advance("offer"); }
        } else if (polled === "draft") {
          const r = await sync.join.countersign(session);
          if (live && !r.pending && r.countersignature) advance("drafted");
        } else {
          const r = await sync.join.accept(session);
          if (live && !r.pending && r.accepted) advance("bundled");
        }
      } catch (e) {
        if (live) failure(e);
      } finally {
        asking = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), JOIN_POLL_MS);
    return () => { live = false; window.clearInterval(timer); };
  }, [polled, relayed, session, step, failure]);

  const next = (to: JoinStep) => { setInput(""); setStep(to); };
  /** Moves by the shared rule. An event that does not apply in this step changes nothing. */
  const advance = (event: Parameters<typeof joinNext>[2]) => { const to = joinNext(step, relayed, event); if (to) next(to); };

  const begin = () => void run(async () => {
    const invited = invitation.trim();
    // The host and the token go to the engine's settings first: the relay and every later sync use them. The typed
    // token leaves state whether or not the engine accepted it.
    try {
      if (host.trim() !== "") await sync.configure(host.trim());
      if (token.trim() !== "") await sync.setToken(token.trim());
    } finally {
      setToken("");
    }
    const r = await sync.join.begin(invited !== "" ? { invitation: invited } : { account: account.trim() });
    setSession(r.session); setRelayed(r.relay); setOut(wireText(r.request)); setCopied(false);
    const to = joinNext("start", r.relay, "begun");
    if (to) next(to);
  });
  const offer = () => {
    const message = parseMessage(input);
    if (!message) { setNotice(T.notJson); return; }
    void run(async () => { const r = await sync.join.offer(session, message); setCode(r.code ?? ""); setOut(wireText(r.reveal ?? {})); setCopied(false); advance("offer"); });
  };
  const confirm = () => void run(async () => {
    await sync.join.confirm(session, typed);
    setTyped("");
    advance("confirmed");
  });
  const draft = () => {
    const message = parseMessage(input);
    if (!message) { setNotice(T.notJson); return; }
    void run(async () => { const r = await sync.join.countersign(session, message); setOut(r.countersignature ?? ""); setCopied(false); advance("drafted"); });
  };
  const bundle = () => {
    const parsed = parseBundle(input);
    if (!parsed) { setNotice(T.notJson); return; }
    void run(async () => { await sync.join.accept(session, parsed); advance("bundled"); });
  };
  const open = () => void run(async () => {
    // The password and Secret Key leave state on success and on refusal alike.
    const r = await sync.join.finish(session, password, secretKey.trim()).finally(() => { setPassword(""); setSecretKey(""); });
    if (r.joined) onJoined();
  });
  const copy = () => void run(async () => { await copyText(out); setCopied(true); });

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
            <Button variant="primary" data-testid="join-signature-next" onClick={() => { setOut(""); advance("signed"); }}>{T.continue}</Button>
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

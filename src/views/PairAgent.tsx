import { useState, type FormEvent } from "react";
import { Button, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { AGENT_COPY as T } from "../copy/agents";
import { EngineError } from "@rightkit/vault-ui";
import { agents } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

/** The refusals the engine gives a pairing that a person can correct. Any other refusal reads as a plain failure. */
const REFUSALS = new Map<string, string>([
  ["user_required", T.userRequired],
  ["invalid", T.invalid],
  ["limit", T.limit],
]);

/**
 * Pairs one program with the vault. The program and the OS user it runs as are required: the engine refuses a pairing
 * without them. A pairing gives the program no credential.
 */
export default function PairAgent({ onPaired, onCancel }: { onPaired: () => void; onCancel: () => void }) {
  const guard = useVaultGuard();
  const [name, setName] = useState("");
  const [harness, setHarness] = useState("");
  const [executable, setExecutable] = useState("");
  const [user, setUser] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const missingName = !name.trim();
  const missingExecutable = !executable.trim();
  const missingUser = !user.trim();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setNotice("");
    if (missingName || missingExecutable || missingUser) return;
    setBusy(true);
    const outcome = await guard(async () => {
      try {
        await agents.pair({ display_name: name.trim(), harness: harness.trim(), executable: executable.trim(), user: user.trim() });
        return { ok: true as const };
      } catch (err) {
        const message = err instanceof EngineError ? REFUSALS.get(err.code) : undefined;
        if (message) return { ok: false as const, message };
        throw err;
      }
    }, () => setNotice(T.failed));
    setBusy(false);
    if (!outcome) return;
    if (outcome.ok) onPaired();
    else setNotice(outcome.message);
  };

  return (
    <form className="rp-panel flex flex-col gap-4 p-5" onSubmit={(e) => void submit(e)} noValidate data-testid="pair-form" aria-label={T.pairTitle}>
      <SectionTitle as="h3">{T.pairTitle}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.pairNote}</p>
      {notice ? <Notice tone="bad" data-testid="pair-notice">{notice}</Notice> : null}
      <FormStack>
        <Field label={T.nameLabel} note={T.nameNote} error={tried && missingName ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          )}
        </Field>
        <Field label={T.harnessLabel}>
          {(f) => (
            <Input {...f} data-testid="pair-harness" value={harness} onChange={(e) => setHarness(e.target.value)} autoComplete="off" />
          )}
        </Field>
        <Field label={T.executableLabel} note={T.executableNote} error={tried && missingExecutable ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-executable" spellCheck={false} autoComplete="off" value={executable} onChange={(e) => setExecutable(e.target.value)} />
          )}
        </Field>
        <Field label={T.userLabel} note={T.userNote} error={tried && missingUser ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-user" spellCheck={false} autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} />
          )}
        </Field>
      </FormStack>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" data-testid="pair-cancel" onClick={onCancel}>{T.cancel}</Button>
        <Button variant="primary" type="submit" data-testid="pair-submit" disabled={busy}>{T.submitPair}</Button>
      </div>
    </form>
  );
}

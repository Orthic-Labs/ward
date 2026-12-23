import { Button, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { AGENT_COPY as T } from "../copy/agents";
import { usePairAgent, type PairAgentRefusal } from "@rightkit/vault-ui";
import { agents } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

/** The words for the refusals a person can correct. Any other refusal reads as a plain failure. */
const REFUSALS: Record<PairAgentRefusal, string> = { user_required: T.userRequired, invalid: T.invalid, limit: T.limit };
const WORDS = { failed: T.failed, refusal: (reason: PairAgentRefusal) => REFUSALS[reason] };

/**
 * Pairs one program with the vault. The program and the OS user it runs as are required: the engine refuses a pairing
 * without them. A pairing gives the program no credential.
 */
export default function PairAgent({ onPaired, onCancel }: { onPaired: () => void; onCancel: () => void }) {
  const guard = useVaultGuard();
  const [{ name, harness, executable, user, tried, busy, notice }, form] = usePairAgent({ agents, guard, words: WORDS, onPaired });

  return (
    <form className="rp-panel flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); void form.submit(); }} noValidate data-testid="pair-form" aria-label={T.pairTitle}>
      <SectionTitle as="h3">{T.pairTitle}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.pairNote}</p>
      {notice ? <Notice tone="bad" data-testid="pair-notice">{notice}</Notice> : null}
      <FormStack>
        <Field label={T.nameLabel} note={T.nameNote} error={tried && form.missing("name") ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-name" autoFocus value={name} onChange={(e) => form.type("name", e.target.value)} autoComplete="off" />
          )}
        </Field>
        <Field label={T.harnessLabel}>
          {(f) => (
            <Input {...f} data-testid="pair-harness" value={harness} onChange={(e) => form.type("harness", e.target.value)} autoComplete="off" />
          )}
        </Field>
        <Field label={T.executableLabel} note={T.executableNote} error={tried && form.missing("executable") ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-executable" spellCheck={false} autoComplete="off" value={executable} onChange={(e) => form.type("executable", e.target.value)} />
          )}
        </Field>
        <Field label={T.userLabel} note={T.userNote} error={tried && form.missing("user") ? T.required : undefined}>
          {(f) => (
            <Input {...f} data-testid="pair-user" spellCheck={false} autoComplete="off" value={user} onChange={(e) => form.type("user", e.target.value)} />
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

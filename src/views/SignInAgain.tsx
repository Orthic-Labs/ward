import { Button, ConfirmDialog, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { useSetAside } from "@rightkit/vault-ui";
import { againCopy as T } from "../copy/again";
import { useUnsaved } from "../lib/unsaved";

export type SigningInAgain = ReturnType<typeof useSetAside>;

/** Sync stopped for good on this computer, or was never on: only a fresh sign-in helps, and that needs a computer with no vault. */
const ENDED = ["self_revoked", "auth"];
export const offersSignIn = (code: string | undefined): boolean => code === "not_configured" || (code !== undefined && ENDED.includes(code));

/** On the sync page: what is wrong, and the way back. */
export function SignInAgain({ code, again: [state, control], onExport }: { code: string; again: SigningInAgain; onExport: () => void }) {
  const { leave } = useUnsaved();
  return (
    <section className="rp-panel flex flex-col items-start gap-3 p-5" data-testid="sign-in-again">
      <SectionTitle>{T.title}</SectionTitle>
      <p className="m-0 text-sm">{ENDED.includes(code) ? T.ended : T.never}</p>
      <p className="rp-muted m-0 text-sm">{T.keep}</p>
      {state.refusal ? <Notice tone="bad" data-testid="again-refusal">{T.refusals[state.refusal] ?? T.failed}</Notice> : null}
      <div className="flex gap-2">
        <Button variant="primary" data-testid="again-start" disabled={state.step === "moving"} onClick={() => leave(control.ask)}>{state.step === "moving" ? T.moving : T.start}</Button>
        <Button variant="secondary" data-testid="again-export" onClick={() => leave(onExport)}>{T.exportFirst}</Button>
      </div>
      {state.step === "asking" ? (
        <ConfirmDialog title={T.askTitle} description={T.askBody} confirmLabel={T.confirm} cancelLabel={T.cancel} onConfirm={() => void control.confirm()} onCancel={control.cancel} />
      ) : null}
    </section>
  );
}

/** Where the old vault went. It stands above the sign-in screen until it is closed. */
export function MovedAside({ again: [state, control] }: { again: SigningInAgain }) {
  if (state.step !== "done" || !state.moved) return null;
  return (
    <div className="p-3">
      <Notice tone={state.moved.unsent ? "warn" : "info"} data-testid="again-moved" action={<Button variant="ghost" size="sm" data-testid="again-close" onClick={control.cancel}>{T.close}</Button>}>
        {state.moved.unsent ? T.unsent : T.moved} <span className="rp-mono break-all">{state.moved.folder}</span>
      </Notice>
    </div>
  );
}

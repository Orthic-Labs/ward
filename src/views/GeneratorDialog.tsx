import { useState } from "react";
import { Button, Checkbox, Dialog, Field, Input, Notice, SegmentedControl, Slider } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { copySecret, copyText } from "../lib/clipboard";
import { type GeneratedKind, type GeneratorSettings, type UsernameStyle, useGenerator } from "@rightkit/vault-ui";
import { generators, kept, vault } from "../lib/clients";
import { useVaultGuard } from "../lib/session";

const T = COPY.generator;
const L = LIST.generator;
const MODE_OPTIONS: readonly { value: GeneratedKind; label: string }[] = [
  { value: "password", label: L.modes.password },
  { value: "passphrase", label: L.modes.passphrase },
  { value: "username", label: L.modes.username },
];
const STYLE_OPTIONS: readonly { value: UsernameStyle; label: string }[] = [
  { value: "words", label: L.styleWords },
  { value: "random", label: L.styleRandom },
];

/** What the generator opens with. */
const INITIAL: GeneratorSettings = {
  mode: "password",
  length: 24, lower: true, upper: true, digits: true, symbols: true,
  words: 6, separator: "-", capitalize: false, addDigit: false,
  style: "words",
};
const NOTES = { copied: COPY.vault.copied, copiedSecret: COPY.vault.copySecretNote, kept: L.kept, forgotten: L.forgotten, cleared: L.cleared };
const ERRORS = { generate: L.generateFailed, keep: L.keepFailed, copy: L.actionFailed };
const KEPT_ERRORS = { list: L.listFailed, show: L.showFailed, change: L.actionFailed };

/**
 * Generator over the engine: a password (`vault.generate`), a passphrase (`vault.generate.passphrase`) or a user name
 * (`vault.generate.username`). The engine makes every value. A password or passphrase stays masked until Show (then
 * auto-hides like any reveal). A user name is not a secret and is shown as text. A value is kept in the vault engine
 * only when the owner chooses Keep; kept values are listed without content and shown one at a time on request. The
 * window holds no value once this dialog closes. `onUse` hands the value to the form that opened the dialog.
 */
export default function GeneratorDialog({ onUse, onClose }: { onUse?: (value: string) => void; onClose: () => void }) {
  const guard = useVaultGuard();
  const {
    settings, generated, noClass, keptValues, revealedId, error, keptError, note,
    shownValue, shownKept, toggleValue, hideKept, generate, change, copy, keep, show, forget, clearKept,
  } = useGenerator({ vault, generators, kept, guard, copyText, copySecret, initial: INITIAL });
  const { mode, lower, upper, digits, symbols, separator, capitalize, addDigit, style } = settings;
  // The sliders move freely; the engine is asked once the gesture ends.
  const [draftLength, setDraftLength] = useState(INITIAL.length);
  const [draftWords, setDraftWords] = useState(INITIAL.words);
  const [clearAsk, setClearAsk] = useState(false);

  const chooseMode = (next: GeneratedKind) => {
    setClearAsk(false);
    change({ mode: next });
  };

  // A user name is shown as text; a password or passphrase is masked until Show.
  const masked = mode !== "username";

  return (
    <Dialog
      title={T.title}
      description={T.note}
      onClose={onClose}
      width={540}
      actions={
        <>
          <Button data-testid="generator-close" onClick={onClose}>{T.close}</Button>
          {onUse ? <Button variant="primary" data-testid="generator-use" disabled={generated === undefined || mode === "username"} onClick={() => { if (generated !== undefined) { onUse(generated.value); onClose(); } }}>{T.use}</Button> : null}
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="generator">
        <SegmentedControl<GeneratedKind> label={L.modeLabel} value={mode} options={MODE_OPTIONS} onChange={chooseMode} />

        {mode === "password" ? (
          <>
            <Slider label={T.length} min={8} max={64} value={draftLength} onChange={setDraftLength} onChangeEnd={(length) => change({ length })} format={(n) => `${n} characters`} data-testid="generator-length" />
            <div className="grid grid-cols-2 gap-2">
              <Checkbox label={T.lower} checked={lower} onChange={(lower) => change({ lower })} />
              <Checkbox label={T.upper} checked={upper} onChange={(upper) => change({ upper })} />
              <Checkbox label={T.digits} checked={digits} onChange={(digits) => change({ digits })} />
              <Checkbox label={T.symbols} checked={symbols} onChange={(symbols) => change({ symbols })} />
            </div>
          </>
        ) : mode === "passphrase" ? (
          <>
            <Slider label={L.words} min={3} max={12} value={draftWords} onChange={setDraftWords} onChangeEnd={(words) => change({ words })} format={(n) => `${n} words`} data-testid="generator-words" />
            <Field label={L.separator} note={L.separatorNote}>
              {(props) => <Input {...props} data-testid="generator-separator" value={separator} maxLength={4} autoComplete="off" spellCheck={false} onChange={(e) => change({ separator: e.target.value })} />}
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Checkbox label={L.capitalize} checked={capitalize} onChange={(capitalize) => change({ capitalize })} />
              <Checkbox label={L.addDigit} checked={addDigit} onChange={(addDigit) => change({ addDigit })} />
            </div>
          </>
        ) : (
          <>
            <SegmentedControl<UsernameStyle> label={L.styleLabel} value={style} options={STYLE_OPTIONS} onChange={(style) => change({ style })} />
            <div className="rp-muted text-xs">{L.userNameNote}</div>
          </>
        )}

        <div className="rp-panel flex items-center gap-2 px-3 py-2">
          <div className={masked ? "rp-mono min-w-0 flex-1 break-all" : "min-w-0 flex-1 break-all"} data-testid="generator-value" data-state={!masked ? "shown" : shownValue !== undefined ? "revealed" : "hidden"}>
            {masked ? (shownValue ?? COPY.vault.hidden) : (generated?.value ?? "")}
          </div>
          {masked ? (
            <Button variant="ghost" size="sm" data-testid="generator-toggle" disabled={generated === undefined} onClick={toggleValue}>
              {shownValue !== undefined ? T.hide : T.show}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" data-testid="generator-copy" disabled={generated === undefined} onClick={copy}>{T.copy}</Button>
        </div>
        {generated?.bits !== undefined ? <div className="rp-muted text-xs" data-testid="generator-bits">{L.bits(generated.bits)}</div> : null}
        {note ? <div className="rp-muted text-xs" role="status">{NOTES[note]}</div> : null}
        {error ? <Notice tone="bad">{ERRORS[error]}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" data-testid="generator-again" disabled={noClass} onClick={() => void generate()}>{T.regenerate}</Button>
          <Button variant="secondary" size="sm" data-testid="generator-keep" disabled={generated === undefined} onClick={keep}>{L.keep}</Button>
        </div>

        <section className="flex flex-col gap-2 border-t pt-3" aria-labelledby="generator-kept-title" data-testid="generator-kept" style={{ borderColor: "var(--rk-line)" }}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="generator-kept-title" className="m-0 text-sm font-semibold">{L.keptTitle}</h2>
            {keptValues && keptValues.length > 0 ? (
              clearAsk ? (
                <span className="flex items-center gap-2">
                  <span className="rp-muted text-xs">{L.clearTitle}</span>
                  <Button variant="danger" size="sm" data-testid="generator-clear-confirm" onClick={() => { setClearAsk(false); clearKept(); }}>{L.clearConfirm}</Button>
                  <Button variant="ghost" size="sm" onClick={() => setClearAsk(false)}>{COPY.vault.cancel}</Button>
                </span>
              ) : (
                <Button variant="ghost" size="sm" data-testid="generator-clear-all" onClick={() => setClearAsk(true)}>{L.clearAll}</Button>
              )
            ) : null}
          </div>
          {keptError ? <Notice tone="bad">{KEPT_ERRORS[keptError]}</Notice> : null}
          {keptValues === undefined ? null : keptValues.length === 0 ? (
            <div className="rp-muted text-sm" data-testid="generator-kept-empty">{L.keptEmpty}</div>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0" data-testid="generator-kept-list">
              {keptValues.map((entry) => {
                const open = revealedId === entry.id && shownKept !== undefined;
                const name = L.modes[entry.kind];
                return (
                  <li key={entry.id} className="flex flex-wrap items-center gap-2 border-b py-2" data-kept-id={entry.id} style={{ borderColor: "var(--rk-line)" }}>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">{name}</div>
                      <div className="rp-muted text-xs">{L.keptLine(name, entry.length)} · {L.keptOn(new Date(entry.at * 1000).toLocaleString())}</div>
                      {open ? <div className="rp-mono break-all text-sm" data-testid="generator-kept-value">{shownKept}</div> : null}
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => (open ? hideKept() : void show(entry.id))}>{open ? L.hide : L.show}</Button>
                    <Button variant="ghost" size="sm" onClick={() => forget(entry.id)}>{L.forget}</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
}

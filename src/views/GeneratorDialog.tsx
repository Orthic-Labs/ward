import { useState } from "react";
import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, Checkbox, Dialog, Field, Input, Notice, SegmentedControl, Slider } from "@rightkit/react-shell/react";
import { COPY } from "../copy";
import { LIST } from "../copy/list";
import { copySecret, copyText } from "../lib/clipboard";
import { useVaultGuard, useCopyAction, type GeneratorMode, type UsernameStyle, useGenerator, DEFAULT_GENERATOR_SETTINGS, MAX_SEPARATOR_CHARS, PASSPHRASE_WORD_LIMITS, PASSWORD_LENGTH_LIMITS, PIN_LENGTH_LIMITS } from "@rightkit/vault-ui";
import { generators, kept, vault } from "../lib/clients";

const T = COPY.generator;
const L = LIST.generator;
const MODE_OPTIONS: readonly { value: GeneratorMode; label: string }[] = [
  { value: "password", label: L.modes.password },
  { value: "passphrase", label: L.modes.passphrase },
  { value: "pin", label: L.modes.pin },
  { value: "username", label: L.modes.username },
];
/** What a password box can take. */
const SECRET_MODES = MODE_OPTIONS.filter((o) => o.value !== "username");
const STYLE_OPTIONS: readonly { value: UsernameStyle; label: string }[] = [
  { value: "words", label: L.styleWords },
  { value: "random", label: L.styleRandom },
];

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
    secret: masked, usable, clearAsk, shownValue, shownKept, toggleValue, hideKept, generate, change, copy, keep, show, forget,
    askClear, cancelClear, clearKept,
  } = useGenerator({ vault, generators, kept, guard, copyText, copySecret, initial: DEFAULT_GENERATOR_SETTINGS });
  const { mode, lower, upper, digits, symbols, separator, capitalize, addDigit, style } = settings;
  // The sliders move freely; the engine is asked once the gesture ends.
  const [draftLength, setDraftLength] = useState(DEFAULT_GENERATOR_SETTINGS.length);
  const [draftWords, setDraftWords] = useState(DEFAULT_GENERATOR_SETTINGS.words);
  const [draftPinLength, setDraftPinLength] = useState(DEFAULT_GENERATOR_SETTINGS.pinLength ?? 6);

  return (
    <Dialog
      title={T.title}
      description={T.note}
      onClose={onClose}
      width={540}
      actions={
        <>
          <Button data-testid="generator-close" onClick={onClose}>{T.close}</Button>
          {onUse ? <Button variant="primary" data-testid="generator-use" disabled={usable === undefined} onClick={() => { if (usable !== undefined) { onUse(usable); onClose(); } }}>{T.use}</Button> : null}
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="generator">
        <SegmentedControl<GeneratorMode> label={L.modeLabel} value={mode} options={onUse ? SECRET_MODES : MODE_OPTIONS} onChange={(mode) => change({ mode })} />

        {mode === "password" ? (
          <>
            <SliderHead label={T.length} value={L.characters(draftLength)} />
            <Slider label={T.length} {...PASSWORD_LENGTH_LIMITS} value={draftLength} onChange={setDraftLength} onChangeEnd={(length) => change({ length })} format={L.characters} data-testid="generator-length" />
            <div className="grid grid-cols-2 gap-2">
              <Checkbox label={T.lower} checked={lower} onChange={(lower) => change({ lower })} />
              <Checkbox label={T.upper} checked={upper} onChange={(upper) => change({ upper })} />
              <Checkbox label={T.digits} checked={digits} onChange={(digits) => change({ digits })} />
              <Checkbox label={T.symbols} checked={symbols} onChange={(symbols) => change({ symbols })} />
            </div>
          </>
        ) : mode === "passphrase" ? (
          <>
            <SliderHead label={L.words} value={L.wordUnit(draftWords)} />
            <Slider label={L.words} {...PASSPHRASE_WORD_LIMITS} value={draftWords} onChange={setDraftWords} onChangeEnd={(words) => change({ words })} format={L.wordUnit} data-testid="generator-words" />
            <Field label={L.separator} note={L.separatorNote}>
              {(props) => <Input {...props} data-testid="generator-separator" value={separator} maxLength={MAX_SEPARATOR_CHARS} autoComplete="off" spellCheck={false} onChange={(e) => change({ separator: e.target.value })} />}
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Checkbox label={L.capitalize} checked={capitalize} onChange={(capitalize) => change({ capitalize })} />
              <Checkbox label={L.addDigit} checked={addDigit} onChange={(addDigit) => change({ addDigit })} />
            </div>
          </>
        ) : mode === "pin" ? (
          <>
            <SliderHead label={L.pinLength} value={L.pinUnit(draftPinLength)} />
            <Slider label={L.pinLength} {...PIN_LENGTH_LIMITS} value={draftPinLength} onChange={setDraftPinLength} onChangeEnd={(pinLength) => change({ pinLength })} format={L.pinUnit} data-testid="generator-pin-length" />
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
                  <Button variant="danger" size="sm" data-testid="generator-clear-confirm" onClick={clearKept}>{L.clearConfirm}</Button>
                  <Button variant="ghost" size="sm" onClick={cancelClear}>{COPY.vault.cancel}</Button>
                </span>
              ) : (
                <Button variant="ghost" size="sm" data-testid="generator-clear-all" onClick={askClear}>{L.clearAll}</Button>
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
                      <div className="rp-muted text-xs">{L.keptLine(name, entry.length)} · {L.keptOn(formatUnixDateTime(entry.at))}</div>
                      {open ? <div className="rp-mono break-all text-sm" data-testid="generator-kept-value">{shownKept}</div> : null}
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => (open ? hideKept() : void show(entry.id))}>{open ? L.hide : L.show}</Button>
                    <CopyKept id={entry.id} />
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

/** Copies one kept value without showing it. */
function CopyKept({ id }: { id: string }) {
  const guard = useVaultGuard();
  const { copied, problem, run } = useCopyAction(guard);
  return <Button variant="ghost" size="sm" data-testid="generator-kept-copy" title={problem || undefined} onClick={() => void run(() => copySecret(() => kept.reveal(id)))}>{copied ? NOTES.copied : T.copy}</Button>;
}

/** The slider's name and value in sight. The slider itself says both to a screen reader. */
function SliderHead({ label, value }: { label: string; value: string }) {
  return (
    <div className="-mb-2 flex justify-between text-sm" aria-hidden="true">
      <span>{label}</span>
      <span className="rp-muted" data-testid="generator-size">{value}</span>
    </div>
  );
}

import { useState } from "react";
import { describedGuard, generatorVault } from "@rightkit/vault-web";
import { useGenerator, type GeneratorSettings } from "@rightkit/vault-ui";
import { COPY } from "./copy";
import { copySecret } from "./clipboard";
import { messageOf, useSession } from "./session";

const T = COPY.generator;
/** What the panel opens with. The web offers passwords only; the passphrase and user name settings are never used. */
const SETTINGS: GeneratorSettings = {
  mode: "password", length: 24, lower: true, upper: true, digits: true, symbols: true,
  words: 6, separator: "-", capitalize: false, addDigit: false, style: "words",
};

/**
 * Password generator. The value is made by the vault core in the worker, stays masked until Show (then hides itself
 * after the reveal window like any reveal) and is dropped when this panel closes. `onUse` hands it to the form.
 */
export default function Generator({ onUse, onClose }: { onUse?: (value: string) => void; onClose: () => void }) {
  const { call } = useSession();
  const [sources] = useState(() => ({ vault: generatorVault(call), guard: describedGuard(messageOf), copySecret, initial: SETTINGS }));
  const generator = useGenerator(sources);
  const { settings, generated, noClass, shownValue } = generator;
  const error = generator.error === "copy" ? COPY.web.copyFailed : generator.error === "generate" ? (generator.errorDetail ?? COPY.web.errorGeneric) : "";

  return (
    <section className="rp-panel rp-stack" data-testid="generator" aria-label={T.title}>
      <h2>{T.title}</h2>
      <p className="rp-muted rp-small">{T.note}</p>
      <label className="rp-field">{T.length}: {settings.length}
        <input type="range" min={8} max={64} value={settings.length} onChange={(e) => generator.change({ length: Number(e.target.value) })} data-testid="generator-length" />
      </label>
      <div className="rp-grid2">
        <label className="rp-check"><input type="checkbox" checked={settings.lower} onChange={(e) => generator.change({ lower: e.target.checked })} />{T.lower}</label>
        <label className="rp-check"><input type="checkbox" checked={settings.upper} onChange={(e) => generator.change({ upper: e.target.checked })} />{T.upper}</label>
        <label className="rp-check"><input type="checkbox" checked={settings.digits} onChange={(e) => generator.change({ digits: e.target.checked })} />{T.digits}</label>
        <label className="rp-check"><input type="checkbox" checked={settings.symbols} onChange={(e) => generator.change({ symbols: e.target.checked })} />{T.symbols}</label>
      </div>
      <div className="rp-row-plain">
        <div className="rp-mono rp-break rp-grow" data-testid="generator-value" data-state={shownValue !== undefined ? "revealed" : "hidden"}>{shownValue ?? COPY.vault.hidden}</div>
        <button className="rp-btn" data-variant="ghost" disabled={generated === undefined} onClick={generator.toggleValue}>{shownValue !== undefined ? T.hide : T.show}</button>
        <button className="rp-btn" data-variant="ghost" disabled={generated === undefined} onClick={generator.copy}>{T.copy}</button>
      </div>
      {shownValue !== undefined ? <p className="rp-faint rp-small">{COPY.vault.revealIn} {generator.secondsLeft}{COPY.vault.seconds}</p> : null}
      {generator.note === "copiedSecret" ? <p className="rp-muted rp-small" role="status">{COPY.vault.copySecretNote}</p> : null}
      {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
      <div className="rp-row-plain">
        <button className="rp-btn" disabled={noClass} onClick={() => void generator.generate()}>{T.regenerate}</button>
        {onUse ? <button className="rp-btn" data-variant="primary" disabled={generated === undefined} onClick={() => { if (generated !== undefined) { onUse(generated.value); onClose(); } }}>{T.use}</button> : null}
        <button className="rp-btn" data-variant="ghost" onClick={onClose}>{T.close}</button>
      </div>
    </section>
  );
}

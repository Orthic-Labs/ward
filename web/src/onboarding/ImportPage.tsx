import { useState } from "react";
import { messageOf, useSession } from "../ui/session";
import { O } from "./copy";

const I = O.importer;
/** What the vault core reads at most (`MAX_IMPORT_BYTES`). Checked before the file is read into memory. */
const MAX_IMPORT_BYTES = 32 * 1024 * 1024;

/** Choose where passwords come from and give the export file to the vault core, which reads it and saves. */
export default function ImportPage({ onBack }: { onBack: () => void }) {
  const { call, changed } = useSession();
  const [source, setSource] = useState<(typeof I.sources)[number]>(I.sources[0]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  const take = async (file: File) => {
    setBusy(true);
    setResult("");
    setError("");
    if (file.size > MAX_IMPORT_BYTES) {
      setError(I.tooLarge);
      setBusy(false);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const report = await call("import_file", { source: source.id, bytes }, [bytes]);
      setResult(I.done(report.saved, report.skipped, report.failed.length + report.rejected));
      changed();
    } catch (refused) {
      setError(messageOf(refused));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rp-page" data-testid="import-page">
      <div className="rp-auth-head">
        <h1>{I.title}</h1>
        <p className="rp-muted">{I.body}</p>
      </div>
      <div className="rp-import">
        <div className="rp-stack">
          <fieldset className="rp-sources">
            <legend className="rp-muted rp-small">{I.sourcesLabel}</legend>
            {I.sources.map((s) => (
              <label className="rp-source" key={s.id}>
                <input type="radio" name="import-source" value={s.id} checked={source.id === s.id} onChange={() => setSource(s)} />
                <span>{s.label}</span>
              </label>
            ))}
          </fieldset>
          <label className="rp-drop">
            <strong>{I.drop(source.label)}</strong>
            <span className="rp-btn">{I.choose}</span>
            <input
              className="rp-visually-hidden"
              type="file"
              data-testid="import-file"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void take(file);
              }}
            />
          </label>
          {busy ? <p className="rp-muted" role="status">{I.working}</p> : null}
          {result ? <p className="rp-notice" role="status" data-testid="import-result">{result}</p> : null}
          {error ? <p className="rp-notice" data-tone="bad" role="alert">{error}</p> : null}
          <p className="rp-notice" data-tone="warn">{I.warning}</p>
          <div><button className="rp-btn" data-variant="ghost" onClick={onBack}>{I.back}</button></div>
        </div>
        <aside className="rp-panel rp-stack-sm">
          <h2 className="rp-h3">{I.carriesTitle}</h2>
          <dl className="rp-facts">
            {I.carries.map((kind) => (
              <div className="rp-fact" key={kind}><dt>{kind}</dt><dd>{I.yes}</dd></div>
            ))}
            <div className="rp-fact" data-tone="warn"><dt>{I.passkeys}</dt><dd>{I.depends}</dd></div>
          </dl>
          <p className="rp-muted rp-small">{I.passkeysNote}</p>
        </aside>
      </div>
    </section>
  );
}

import { useState } from "react";
import { WEB_IMPORT_WIRED } from "./config";
import { O } from "./copy";

const I = O.importer;

/**
 * Choosing where passwords come from, and what will and will not come across. Reading and saving an export is
 * @rightkit/vault-web's; until this build has it, the page says so and offers no file picker. Nothing here opens a file.
 */
export default function ImportPage({ onBack, onFile }: { onBack: () => void; onFile?: (source: string, file: File) => void }) {
  const [source, setSource] = useState<string>(I.sources[0]);
  const ready = WEB_IMPORT_WIRED && onFile !== undefined;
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
            {I.sources.map((name) => (
              <label className="rp-source" key={name}>
                <input type="radio" name="import-source" value={name} checked={source === name} onChange={() => setSource(name)} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          {ready ? (
            <label className="rp-drop">
              <strong>{I.drop(source)}</strong>
              <span className="rp-btn">{I.choose}</span>
              <input
                className="rp-visually-hidden"
                type="file"
                data-testid="import-file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onFile(source, file);
                }}
              />
            </label>
          ) : (
            <p className="rp-notice" role="status" data-testid="import-unavailable">{I.notWired}</p>
          )}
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
          <p className="rp-muted rp-small">{I.batchNote}</p>
        </aside>
      </div>
    </section>
  );
}

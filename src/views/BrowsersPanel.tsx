import { Button, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { browsersCopy as T } from "../copy/browsers";
import { useBrowsers } from "@rightkit/vault-ui";
import { browsers } from "../lib/clients";

/** Connects the browser extension to this app, for each browser on this computer. Works while the vault is locked. */
export default function BrowsersPanel() {
  const { list, busy, problem, connected, install, remove } = useBrowsers(browsers);
  return (
    <section className="flex flex-col gap-3" data-testid="browsers-panel">
      <SectionTitle>{T.title}</SectionTitle>
      <p className="rp-muted m-0 text-sm">{T.body}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {list.map((b) => (
          <li key={b.browser} className="flex justify-between gap-3" data-testid={`browser-${b.browser}`}>
            <span>{T.name[b.browser] ?? b.browser}</span>
            <span className="rp-muted">{T.state[b.state]}</span>
          </li>
        ))}
      </ul>
      {problem !== undefined ? <Notice tone="bad" data-testid="browsers-problem">{problem || T.failed}</Notice> : null}
      <div className="flex gap-2">
        <Button variant="primary" type="button" data-testid="browsers-connect" disabled={busy} onClick={() => void install()}>
          {busy ? T.working : T.connect}
        </Button>
        {connected ? (
          <Button variant="secondary" type="button" data-testid="browsers-disconnect" disabled={busy} onClick={() => void remove()}>
            {T.disconnect}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

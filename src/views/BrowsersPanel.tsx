import { Button, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { browsersCopy as T } from "../copy/browsers";
import { useBrowserPairings, useBrowsers } from "@rightkit/vault-ui";
import { browsers } from "../lib/clients";
import NeverSites from "./NeverSites";

/** Connects the browser extension to this app, for each browser on this computer. Works while the vault is locked. */
export default function BrowsersPanel({ unlocked, onLocked }: { unlocked: boolean; onLocked: () => void }) {
  const { list, busy, problem, connected, install, remove } = useBrowsers(browsers);
  const pairings = useBrowserPairings(browsers);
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
      {pairings.pending.map((request) => (
        <div key={request.key} className="flex items-center gap-3 text-sm" data-testid="browser-request">
          <span className="flex-1">{T.asking}</span>
          <strong className="font-mono text-lg tracking-widest">{request.code}</strong>
          <Button variant="primary" type="button" data-testid="browser-approve" onClick={() => void pairings.decide(request.key, true)}>
            {T.approve}
          </Button>
          <Button variant="secondary" type="button" data-testid="browser-refuse" onClick={() => void pairings.decide(request.key, false)}>
            {T.refuse}
          </Button>
        </div>
      ))}
      {pairings.paired.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm" aria-label={T.paired}>
          {pairings.paired.map((one) => (
            <li key={one.key} className="flex items-center justify-between gap-3">
              <span>{T.extension(one.code)}</span>
              <Button variant="secondary" type="button" onClick={() => void pairings.unpair(one.key)}>
                {T.unpair}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {pairings.problem !== undefined ? <Notice tone="bad" data-testid="pairing-problem">{T.pairingFailed}</Notice> : null}
      {unlocked ? <NeverSites onLocked={onLocked} /> : null}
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

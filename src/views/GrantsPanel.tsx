import { formatUnixDateTime } from "@rightkit/platform-ui";
import { Button, EmptyState, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { useGrantList } from "@rightkit/vault-ui";
import { grantCall } from "../lib/clients";
import { AGENT_COPY as T } from "../copy/agents";

/** What agents hold now (mockup D3): each grant, what it may do and until when, with a way to take it back. */
export default function GrantsPanel() {
  const { grants, failed, busy, revoke, revokeAll } = useGrantList(grantCall);
  return (
    <section className="flex flex-col gap-3" data-testid="agent-grants" aria-label={T.heldTitle}>
      <div className="flex items-center gap-3">
        <SectionTitle>{T.heldTitle}</SectionTitle>
        {grants?.length ? <Button variant="secondary" size="sm" data-testid="grants-revoke-all" disabled={busy} onClick={() => void revokeAll()}>{T.heldRevokeAll}</Button> : null}
      </div>
      {failed ? <Notice tone="bad">{T.failed}</Notice> : null}
      {grants && grants.length === 0 ? <EmptyState title={T.heldNone} /> : null}
      {(grants ?? []).map((grant) => (
        <div key={grant.grant_id} className="rp-panel flex items-start gap-3 p-4" data-testid="agent-grant">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{[grant.agent, grant.service].filter(Boolean).join(" · ")}</div>
            <div className="rp-muted truncate text-sm">{[grant.use, grant.field, grant.host].filter(Boolean).join(" · ")}</div>
            {grant.command ? <div className="rp-mono truncate text-sm">{grant.command}</div> : null}
            {grant.reason ? <div className="rp-muted text-sm">{grant.reason}</div> : null}
            <div className="rp-faint text-xs">{T.heldUntil(formatUnixDateTime(grant.expires_at))}{grant.uses_left === null ? "" : ` · ${T.heldUses(grant.uses_left)}`}</div>
          </div>
          <Button variant="secondary" size="sm" data-testid="grant-revoke" disabled={busy} onClick={() => void revoke(grant.grant_id)}>{T.heldRevoke}</Button>
        </div>
      ))}
    </section>
  );
}

import { Button, Checkbox, ConfirmDialog, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { securityCopy } from "../copy/recovery";
import { pickFolder } from "../lib/files";
import { useConfirm, useVaultGuard, useTravelPanel, type TravelWords } from "@rightkit/vault-ui";
import { travel, vault } from "../lib/clients";

const T = securityCopy.travel;

const WORDS: TravelWords = {
  failed: securityCopy.failed,
  chooseOne: T.chooseOne,
  left: (count, syncStateMoved) => (syncStateMoved ? `${T.left(count)} ${T.stateMoved}` : T.left(count)),
  returned: (count, stillAway) => (stillAway > 0 ? `${T.returned(count)} ${T.stillAway(stillAway)}` : T.returned(count)),
};

const pickTravelFolder = () => pickFolder({ title: T.folder });

/**
 * Travel mode: take chosen collections off this device into a folder the person picks, and bring them back from it.
 * The engine moves the data, keeps the record of what is away and holds sync off while anything is away. This panel
 * only names the collections and the folder, and shows the engine's answer.
 */
export default function TravelPanel() {
  const guard = useVaultGuard();
  const [{ chosen, leaveFolder, returnFolder, busy, notice }, panel] = useTravelPanel({ travel, vault, guard, pickFolder: pickTravelFolder, words: WORDS });
  const [{ pending: confirm }, leaving] = useConfirm(() => void panel.leave());

  const awayIds = panel.awayIds();
  const available = panel.available();

  return (
    <>
      <SectionTitle>{T.title}</SectionTitle>
      <section className="rp-panel flex flex-col gap-4 p-5" data-testid="travel-panel" aria-label={T.title}>
        <p className="rp-muted m-0 text-sm">{T.body}</p>
        {notice ? <Notice tone={notice.tone} data-testid="travel-notice">{notice.text}</Notice> : null}

        <div className="flex flex-col gap-2" data-testid="travel-away">
          <div className="text-sm font-medium">{T.awayTitle}</div>
          {awayIds.length > 0 ? (
            <>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm" data-testid="travel-away-list">
                {awayIds.map((id) => <li key={id} data-testid="travel-away-item">{panel.nameOf(id)}</li>)}
              </ul>
              <Notice tone="info" data-testid="travel-sync-off">{T.syncStays}</Notice>
            </>
          ) : (
            <p className="rp-muted m-0 text-sm" data-testid="travel-away-none">{T.awayNone}</p>
          )}
        </div>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" data-testid="travel-take">
          <legend className="mb-2 text-sm font-medium">{T.take}</legend>
          {available.length === 0 ? <p className="rp-muted m-0 text-sm">{T.none}</p> : null}
          {available.map((c) => (
            <Checkbox key={c.id} label={c.name} checked={chosen.includes(c.id)} onChange={(on) => panel.toggle(c.id, on)} />
          ))}
        </fieldset>
        <FormStack>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={T.folder} note={T.folderNote}>{(f) => (<Input {...f} data-testid="travel-leave-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={leaveFolder} onChange={(e) => panel.setLeaveFolder(e.target.value)} />)}</Field>
            </div>
            <Button variant="secondary" data-testid="travel-leave-browse" disabled={busy} onClick={() => void panel.browse("leaveFolder")}>{T.browse}</Button>
          </div>
        </FormStack>
        <div>
          <Button variant="primary" data-testid="travel-leave" disabled={busy || !panel.leaveReady()} onClick={() => leaving.ask(true)}>{busy ? T.leaving : T.leave}</Button>
        </div>

        <div className="flex flex-col gap-3 border-t pt-4" data-testid="travel-return">
          <SectionTitle as="h3">{T.returnTitle}</SectionTitle>
          <p className="rp-muted m-0 text-sm">{T.returnBody}</p>
          <FormStack>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={T.folder} note={T.folderNote}>{(f) => (<Input {...f} data-testid="travel-return-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={returnFolder} onChange={(e) => panel.setReturnFolder(e.target.value)} />)}</Field>
              </div>
              <Button variant="secondary" data-testid="travel-return-browse" disabled={busy} onClick={() => void panel.browse("returnFolder")}>{T.browse}</Button>
            </div>
          </FormStack>
          <div>
            <Button variant="primary" data-testid="travel-return-run" disabled={busy || !panel.returnReady()} onClick={() => void panel.bringBack()}>{busy ? T.returning : T.returnRun}</Button>
          </div>
        </div>
      </section>
      {confirm ? <ConfirmDialog title={T.confirmTitle} description={T.confirmBody(available.filter((c) => chosen.includes(c.id)).map((c) => c.name).join(", "), leaveFolder)} confirmLabel={T.leave} cancelLabel={T.cancel} onConfirm={leaving.confirm} onCancel={leaving.cancel} /> : null}
    </>
  );
}

import { useCallback, useEffect, useState } from "react";
import { Button, Checkbox, Field, FormStack, Input, Notice, SectionTitle } from "@rightkit/react-shell/react";
import { securityCopy } from "../copy/recovery";
import { pickFolder } from "../lib/files";
import { useVaultGuard } from "../lib/session";
import type { TravelStatus, Collection } from "@rightkit/vault-ui";
import { travel, vault } from "../lib/clients";

const T = securityCopy.travel;

type Note = { tone: "info" | "warn" | "bad"; text: string };

/**
 * Travel mode: take chosen collections off this device into a folder the person picks, and bring them back from it.
 * The engine moves the data, keeps the record of what is away and holds sync off while anything is away. This panel
 * only names the collections and the folder, and shows the engine's answer.
 */
export default function TravelPanel() {
  const guard = useVaultGuard();
  const [status, setStatus] = useState<TravelStatus | undefined>();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [leaveFolder, setLeaveFolder] = useState("");
  const [returnFolder, setReturnFolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Note | undefined>();

  const load = useCallback(async () => {
    const next = await guard(() => travel.status(), (m) => setNotice({ tone: "bad", text: m || securityCopy.failed }));
    if (next) setStatus(next);
    const all = await guard(() => vault.collections(), (m) => setNotice({ tone: "bad", text: m || securityCopy.failed }));
    if (all) setCollections(all);
  }, [guard]);

  useEffect(() => { void load(); }, [load]);

  const awayIds = status?.collections ?? [];
  const available = collections.filter((c) => !awayIds.includes(c.id));
  const nameOf = (id: string): string => collections.find((c) => c.id === id)?.name ?? id;

  const toggle = (id: string, on: boolean) => {
    setChosen((current) => (on ? [...current.filter((x) => x !== id), id] : current.filter((x) => x !== id)));
  };

  const browse = async (setter: (path: string) => void) => {
    setNotice(undefined);
    try {
      const picked = await pickFolder({ title: T.folder });
      if (picked) setter(picked);
    } catch (e) {
      setNotice({ tone: "bad", text: e instanceof Error && e.message ? e.message : securityCopy.failed });
    }
  };

  const leave = async () => {
    setNotice(undefined);
    const folder = leaveFolder.trim();
    const ids = chosen.filter((id) => available.some((c) => c.id === id));
    if (ids.length === 0 || folder === "") { setNotice({ tone: "bad", text: T.chooseOne }); return; }
    setBusy(true);
    const result = await guard(() => travel.leave(folder, ids), (m) => setNotice({ tone: "bad", text: m || securityCopy.failed }));
    setBusy(false);
    if (result) {
      const text = result.sync_state ? `${T.left(result.away.length)} ${T.stateMoved}` : T.left(result.away.length);
      setNotice({ tone: "info", text });
      setChosen([]);
    }
    await load();
  };

  const bringBack = async () => {
    setNotice(undefined);
    const folder = returnFolder.trim();
    if (folder === "") { setNotice({ tone: "bad", text: T.chooseOne }); return; }
    setBusy(true);
    const result = await guard(() => travel.back(folder), (m) => setNotice({ tone: "bad", text: m || securityCopy.failed }));
    setBusy(false);
    if (result) {
      const text = result.away.length > 0 ? `${T.returned(result.returned.length)} ${T.stillAway(result.away.length)}` : T.returned(result.returned.length);
      setNotice({ tone: result.away.length > 0 ? "warn" : "info", text });
    }
    await load();
  };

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
                {awayIds.map((id) => <li key={id} data-testid="travel-away-item">{nameOf(id)}</li>)}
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
            <Checkbox key={c.id} label={c.name} checked={chosen.includes(c.id)} onChange={(on) => toggle(c.id, on)} />
          ))}
        </fieldset>
        <FormStack>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label={T.folder} note={T.folderNote}>{(f) => (<Input {...f} data-testid="travel-leave-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={leaveFolder} onChange={(e) => setLeaveFolder(e.target.value)} />)}</Field>
            </div>
            <Button variant="secondary" data-testid="travel-leave-browse" disabled={busy} onClick={() => void browse(setLeaveFolder)}>{T.browse}</Button>
          </div>
        </FormStack>
        <div>
          <Button variant="primary" data-testid="travel-leave" disabled={busy || chosen.length === 0 || leaveFolder.trim() === ""} onClick={() => void leave()}>{busy ? T.leaving : T.leave}</Button>
        </div>

        <div className="flex flex-col gap-3 border-t pt-4" data-testid="travel-return">
          <SectionTitle as="h3">{T.returnTitle}</SectionTitle>
          <p className="rp-muted m-0 text-sm">{T.returnBody}</p>
          <FormStack>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={T.folder} note={T.folderNote}>{(f) => (<Input {...f} data-testid="travel-return-folder" className="rp-mono" autoComplete="off" spellCheck={false} value={returnFolder} onChange={(e) => setReturnFolder(e.target.value)} />)}</Field>
              </div>
              <Button variant="secondary" data-testid="travel-return-browse" disabled={busy} onClick={() => void browse(setReturnFolder)}>{T.browse}</Button>
            </div>
          </FormStack>
          <div>
            <Button variant="primary" data-testid="travel-return-run" disabled={busy || awayIds.length === 0 || returnFolder.trim() === ""} onClick={() => void bringBack()}>{busy ? T.returning : T.returnRun}</Button>
          </div>
        </div>
      </section>
    </>
  );
}

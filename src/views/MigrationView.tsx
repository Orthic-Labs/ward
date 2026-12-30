import { useState } from "react";
import { Button, Checkbox, ConfirmDialog, DescriptionList, Field, FormStack, Input, Notice, SectionTitle, Select } from "@rightkit/react-shell/react";
import { migrationCopy as T } from "../copy/migration";
import { useVaultGuard, DUPLICATE_MODES, FOLDER_MODES, IMPORT_FORMATS, PLAINTEXT_KINDS, SEALED_EXPORT_FORMAT, exportLeftOut, importNeeds, sourceLabel, useImport, usePlainExport, useSealedExport, type Collection, type DuplicateMode, type FolderMode, type ImportFormat, type ImportPlan, type ImportReport, type PlaintextKind } from "@rightkit/vault-ui";
import { defaults, migration } from "../lib/clients";
import { pickFile, pickSave } from "../lib/files";

/**
 * Import from another manager, sealed export and import, and the plain-text export (RP-C42..RP-C46).
 * Composes `rightkit-vault-import` through the engine: a preview first, then an explicit import of that same file and settings.
 */
export default function MigrationView({ collections, onImported }: { collections: readonly Collection[]; onImported: () => void }) {
  return (
    <div className="h-full min-h-0 overflow-y-auto p-6" data-testid="migration-view">
      <div className="mx-auto flex max-w-3xl flex-col gap-8">
        <h1 className="m-0 text-xl font-semibold">{T.title}</h1>

        <section className="flex flex-col gap-4">
          <div>
            <SectionTitle>{T.importTitle}</SectionTitle>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.importBody}</p>
          </div>
          <ImportFlow collections={collections} onImported={onImported} />
        </section>

        <section className="rp-line flex flex-col gap-4 border-t pt-6" data-testid="sealed-export-section">
          <div>
            <SectionTitle>{T.sealedExportTitle}</SectionTitle>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.sealedExportBody}</p>
          </div>
          <SealedExport />
        </section>

        <section className="rp-line flex flex-col gap-4 border-t pt-6" data-testid="sealed-import-section">
          <div>
            <SectionTitle>{T.sealedImportTitle}</SectionTitle>
            <p className="rp-muted mt-1 mb-0 text-sm">{T.sealedImportBody}</p>
          </div>
          <ImportFlow collections={collections} onImported={onImported} sealed />
        </section>

        <section className="rp-line flex flex-col gap-4 border-t pt-6" data-testid="plain-export-section">
          <PlainExport />
        </section>
      </div>
    </div>
  );
}

interface FlowProps {
  collections: readonly Collection[];
  onImported: () => void;
  /** The Ward sealed file: its format is fixed and its password is the export passphrase. */
  sealed?: boolean;
}

/**
 * One import: choose the file, the destination, the folder and duplicate choices, preview, then import. The import button
 * is enabled only for the preview that was made from the current inputs: every change clears the preview.
 */
function ImportFlow({ collections, onImported, sealed = false }: FlowProps) {
  const guard = useVaultGuard();
  const sealedFormat = sealed ? SEALED_EXPORT_FORMAT : undefined;
  const [state, flow] = useImport({ migration, defaults, guard, collections, sealedFormat, onImported });
  const { format, path, keyFile, password, collection, folders, duplicates, preview, done, busy, error } = state;
  // Totals that do not add up are read before they are accepted, for each preview anew.
  const [accepted, setAccepted] = useState<ImportPlan>();
  const doubtful = preview !== undefined && !preview.report.totals_reconcile;
  const mayImport = preview !== undefined && (!doubtful || accepted === preview.plan);
  const complete = done !== undefined && done.failed.length === 0 && done.report.rejected.length === 0 && done.report.unmapped.length === 0 && done.report.totals_reconcile;
  // Nobody is taken for a user of the first program in the list.
  const [named, setNamed] = useState(sealed);
  const { password: usesPassword, keyFile: usesKeyFile, ready } = importNeeds(state, sealedFormat);

  const ids = sealed
    ? { path: "sealed-import-path", choose: "sealed-import-choose", unlockField: "sealed-import-passphrase", preview: "sealed-import-preview", run: "sealed-import-run", error: "sealed-import-error", message: "sealed-import-message" }
    : { path: "import-path", choose: "import-choose", unlockField: "import-password", preview: "import-preview", run: "import-commit", error: "import-error", message: "import-message" };

  return (
    <div className="flex flex-col gap-4">
      <FormStack>
        {sealed ? null : (
          <Field label={T.format}>{(f) => (
            <Select<ImportFormat | "">
              {...f}
              data-testid="import-format"
              label={T.format}
              value={named ? format : ""}
              onChange={(v) => { if (v) { setNamed(true); flow.change({ format: v }); } }}
              options={[...(named ? [] : [{ value: "" as const, label: T.formatChoose }]), ...IMPORT_FORMATS.map((fmt) => ({ value: fmt, label: T.formats[fmt] ?? fmt }))]}
            />
          )}</Field>
        )}
        <Field label={sealed ? T.sealedImportPath : T.filePath} note={sealed ? undefined : T.filePathNote}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid={ids.path} spellCheck={false} autoComplete="off" value={path} onChange={(e) => flow.change({ path: e.target.value })} />
            <Button variant="secondary" data-testid={ids.choose} onClick={() => void flow.choose("path", pickFile)}>{T.choose}</Button>
          </div>
        )}</Field>
        {usesPassword ? (
          <Field label={sealed ? T.sealedImportPassword : T.password} note={sealed ? T.sealedImportNote : T.passwordNote}>{(f) => (
            <Input {...f} type="password" autoComplete="off" data-testid={ids.unlockField} value={password} onChange={(e) => flow.change({ password: e.target.value })} />
          )}</Field>
        ) : null}
        {usesKeyFile ? (
          <Field label={T.keyFile} note={T.keyFileNote}>{(f) => (
            <div className="flex gap-2">
              <Input {...f} className="min-w-0 flex-1" data-testid="import-key-file" spellCheck={false} autoComplete="off" value={keyFile} onChange={(e) => flow.change({ keyFile: e.target.value })} />
              <Button variant="secondary" data-testid="import-key-file-choose" onClick={() => void flow.choose("keyFile", pickFile)}>{T.choose}</Button>
            </div>
          )}</Field>
        ) : null}
        {collections.length > 0 ? (
          <Field label={T.targetVault}>{(f) => (
            <Select
              {...f}
              data-testid={sealed ? "sealed-import-collection" : "import-collection"}
              label={T.targetVault}
              value={collection}
              onChange={(v) => flow.change({ collection: v })}
              options={collections.map((c) => ({ value: c.id, label: c.name }))}
            />
          )}</Field>
        ) : null}
        <Field label={T.folderMode}>{(f) => (
          <Select<FolderMode>
            {...f}
            data-testid={sealed ? "sealed-import-folder-mode" : "import-folder-mode"}
            label={T.folderMode}
            value={folders}
            onChange={(v) => flow.change({ folders: v })}
            options={FOLDER_MODES.map((m) => ({ value: m, label: T.folderModes[m] ?? m }))}
          />
        )}</Field>
        <Field label={T.duplicateMode}>{(f) => (
          <Select<DuplicateMode>
            {...f}
            data-testid={sealed ? "sealed-import-duplicates" : "import-duplicates"}
            label={T.duplicateMode}
            value={duplicates}
            onChange={(v) => flow.change({ duplicates: v })}
            options={DUPLICATE_MODES.map((m) => ({ value: m, label: T.duplicateModes[m] ?? m }))}
          />
        )}</Field>
      </FormStack>

      {error ? <Notice tone="bad" data-testid={ids.error}>{error}</Notice> : null}
      {preview ? (
        <div className="flex flex-col gap-3" data-testid={sealed ? "sealed-import-plan" : "import-plan"}>
          <Notice tone="info" data-testid={ids.message}>{T.summaryReady(preview.plan.to_save)}</Notice>
          <PlanView plan={preview.plan} />
          <ReportView report={preview.report} />
          {doubtful ? <Checkbox label={T.importAnyway} checked={mayImport} onChange={(on) => setAccepted(on ? preview.plan : undefined)} /> : null}
        </div>
      ) : null}
      {done ? (
        <div className="flex flex-col gap-3" data-testid={sealed ? "sealed-import-done" : "import-done"}>
          <Notice tone="ok" data-testid={ids.message}>{T.summaryDone(done.saved, done.skipped_present)}</Notice>
          {done.failed.length > 0 ? (
            <div className="rp-panel flex flex-col gap-2 p-4" data-testid="import-failed">
              <SectionTitle as="h3">{T.failedTitle}</SectionTitle>
              <Notice tone="warn">{T.failedCount(done.failed.length)}</Notice>
              <ul className="rp-muted m-0 max-h-64 list-disc overflow-y-auto pl-5 text-xs" tabIndex={0}>
                {done.failed.map((entry, idx) => (
                  <li key={idx}>{sourceLabel(entry.source)}: {entry.reason}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {!complete ? <Notice tone="warn" data-testid="import-keep-source">{T.keepSource}</Notice> : usesPassword ? null : <Notice tone="warn" data-testid="import-delete-source">{T.deleteSource}</Notice>}
          <ReportView report={done.report} />
        </div>
      ) : null}

      <div className="flex gap-2">
        <Button variant="secondary" data-testid={ids.preview} disabled={busy !== undefined || !ready || !named} onClick={() => void flow.preview()}>
          {busy === "preview" ? T.previewing : sealed ? T.sealedPreview : T.preview}
        </Button>
        <Button variant="primary" data-testid={ids.run} disabled={busy !== undefined || !mayImport} onClick={() => void flow.commit()}>
          {busy === "commit" ? T.committing : sealed ? T.sealedImport : T.commit}
        </Button>
      </div>
    </div>
  );
}

function PlanView({ plan }: { plan: ImportPlan }) {
  return (
    <DescriptionList
      dense
      items={[
        { label: T.planToSaveLabel, value: String(plan.to_save) },
        { label: T.planPresentLabel, value: String(plan.already_present) },
        { label: T.planOtherLabel, value: String(plan.other_password) },
        { label: T.planNewVaults, value: plan.new_collections.length > 0 ? plan.new_collections.join(", ") : T.planNone },
      ]}
    />
  );
}

function ReportView({ report }: { report: ImportReport }) {
  const counts = Object.entries(report.counts);
  const folders = Object.entries(report.folders);
  return (
    <div className="rp-panel flex flex-col gap-3 p-4" data-testid="import-report">
      <SectionTitle as="h3">{T.reportTitle}</SectionTitle>
      <Notice tone={report.totals_reconcile ? "ok" : "bad"}>
        {report.totals_reconcile ? T.reconciledOk : T.reconciledWarn}
      </Notice>
      <DescriptionList
        dense
        items={[
          ...counts.map(([kind, c]) => ({
            label: kind,
            value: `${c.imported} imported of ${c.rows} rows (merged ${c.merged_duplicates}, rejected ${c.rejected}, register again ${c.register_again})`,
          })),
          { label: T.rejected, value: String(report.rejected.length) },
          { label: T.unmapped, value: String(report.unmapped.length) },
          { label: T.registerAgain, value: String(report.must_register_again.length) },
          { label: T.flagged, value: String(report.flagged.length) },
          { label: T.duplicates, value: String(report.duplicates.length) },
          { label: T.weakOrReused, value: String(report.password_flags.length) },
          { label: T.passwordsChecked, value: String(report.passwords_checked) },
        ]}
      />
      {folders.length > 0 ? (
        <div className="flex flex-col gap-1">
          <div className="text-sm font-medium">{T.foldersTitle}</div>
          <DescriptionList dense items={folders.map(([path, n]) => ({ label: path, value: String(n) }))} />
        </div>
      ) : null}
      {report.rejected.length > 0 ? (
        <ul className="rp-muted m-0 max-h-64 list-disc overflow-y-auto pl-5 text-xs" tabIndex={0}>
          {report.rejected.map((entry, idx) => (
            <li key={idx}>{sourceLabel(entry.item)}: {entry.reason}</li>
          ))}
        </ul>
      ) : null}
      {report.must_register_again.length > 0 ? (
        <ul className="rp-muted m-0 max-h-64 list-disc overflow-y-auto pl-5 text-xs" tabIndex={0}>
          {report.must_register_again.map((entry, idx) => (
            <li key={idx}>{sourceLabel(entry.item)}: {entry.reason}</li>
          ))}
        </ul>
      ) : null}
      {report.notes.length > 0 ? (
        <div className="flex flex-col gap-1">
          <div className="text-sm font-medium">{T.notesTitle}</div>
          <ul className="rp-muted m-0 list-disc pl-5 text-xs">
            {report.notes.map((note, idx) => <li key={idx}>{note}</li>)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function SealedExport() {
  const guard = useVaultGuard();
  const [{ path, passphrase, overwrite, busy, done, error }, sealed] = useSealedExport({ migration, guard, pickPath: () => pickSave() });

  const left = done ? exportLeftOut(done) : 0;

  return (
    <>
      <FormStack>
        <Field label={T.exportPath} note={T.exportPathNote}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid="sealed-export-path" spellCheck={false} autoComplete="off" value={path} onChange={(e) => sealed.setPath(e.target.value)} />
            <Button variant="secondary" data-testid="sealed-export-choose" onClick={() => void sealed.choose()}>{T.choosePath}</Button>
          </div>
        )}</Field>
        <Field label={T.passphrase} note={T.passphraseNote}>{(f) => (
          <Input {...f} data-testid="sealed-export-passphrase" type="password" autoComplete="new-password" value={passphrase} onChange={(e) => sealed.setPassphrase(e.target.value)} />
        )}</Field>
        <Checkbox label={T.overwrite} checked={overwrite} onChange={sealed.setOverwrite} />
      </FormStack>
      {error ? <Notice tone="bad" data-testid="sealed-export-error">{error}</Notice> : null}
      {done ? (
        <div className="flex flex-col gap-2" data-testid="sealed-export-done">
          <Notice tone="ok">{T.exportDone(done.report.items, done.bytes)}</Notice>
          {left > 0 ? <Notice tone="info">{T.exportNotCarried(done.report.versions_left_out, done.report.not_carried.length)}</Notice> : null}
        </div>
      ) : null}
      <div>
        <Button variant="secondary" data-testid="sealed-export-run" disabled={busy || !sealed.ready()} onClick={() => void sealed.run()}>
          {busy ? T.exporting : T.runExport}
        </Button>
      </div>
    </>
  );
}

/** Plain text on purpose: every secret is written unencrypted. The engine refuses without `confirm`; this view asks first. */
function PlainExport() {
  const guard = useVaultGuard();
  const [{ kind, path, overwrite, asking, busy, done, error }, plain] = usePlainExport({ migration, guard, pickPath: () => pickSave(), kind: "csv" });

  return (
    <>
      <div>
        <SectionTitle>{T.plainTitle}</SectionTitle>
        <p className="rp-muted mt-1 mb-0 text-sm">{T.plainBody}</p>
      </div>
      <FormStack>
        <Field label={T.plainKind}>{(f) => (
          <Select<PlaintextKind>
            {...f}
            data-testid="plain-kind"
            label={T.plainKind}
            value={kind}
            onChange={plain.setKind}
            options={PLAINTEXT_KINDS.map((k) => ({ value: k, label: T.plainKinds[k] ?? k }))}
          />
        )}</Field>
        <Field label={T.plainPath}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid="plain-path" spellCheck={false} autoComplete="off" value={path} onChange={(e) => plain.setPath(e.target.value)} />
            <Button variant="secondary" data-testid="plain-choose" onClick={() => void plain.choose()}>{T.choosePath}</Button>
          </div>
        )}</Field>
        <Checkbox label={T.overwrite} checked={overwrite} onChange={plain.setOverwrite} />
      </FormStack>
      {error ? <Notice tone="bad" data-testid="plain-error">{error}</Notice> : null}
      {done ? <Notice tone="warn" data-testid="plain-done">{T.plainDone(done.report.items, done.bytes)}</Notice> : null}
      <div>
        <Button variant="danger" data-testid="plain-run" disabled={busy || !plain.ready()} onClick={plain.ask}>
          {busy ? T.plainBusy : T.plainRun}
        </Button>
      </div>
      {asking ? (
        <ConfirmDialog
          danger
          title={T.plainWarnTitle}
          description={T.plainWarnBody}
          confirmLabel={T.plainWarnConfirm}
          cancelLabel={T.cancel}
          onConfirm={() => void plain.confirm()}
          onCancel={plain.cancel}
        />
      ) : null}
    </>
  );
}

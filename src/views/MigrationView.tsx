import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, ConfirmDialog, DescriptionList, Field, FormStack, Input, Notice, SectionTitle, Select } from "@rightkit/react-shell/react";
import { migrationCopy as T } from "../copy/migration";
import { newItemCollection } from "../lib/defaults";
import { pickFile, pickSave } from "../lib/files";
import {
  IMPORT_FORMATS,
  KEY_FILE_FORMATS,
  PASSWORD_FORMATS,
  SEALED_FORMAT,
  migration,
  type DuplicateMode,
  type ExportResult,
  type FolderMode,
  type ImportCommitResult,
  type ImportFormat,
  type ImportPlan,
  type ImportPreviewResult,
  type ImportReport,
  type ImportSource,
  type PlaintextKind,
  type SourceRef,
} from "../lib/migration";
import { useVaultGuard } from "../lib/session";
import type { Collection } from "../lib/vault";

const refLabel = (ref: SourceRef): string => ref.title || ref.record;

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
  /** The RightPass sealed file: its format is fixed and its password is the export passphrase. */
  sealed?: boolean;
}

/**
 * One import: choose the file, the destination, the folder and duplicate choices, preview, then import. The import button
 * is enabled only for the preview that was made from the current inputs: every change clears the preview.
 */
function ImportFlow({ collections, onImported, sealed = false }: FlowProps) {
  const guard = useVaultGuard();
  const [format, setFormat] = useState<ImportFormat>("nordpass_csv");
  const [path, setPath] = useState("");
  const [keyFile, setKeyFile] = useState("");
  const [password, setPassword] = useState("");
  const [collection, setCollection] = useState(collections[0]?.id ?? "");

  // Imports start in the default collection, unless another one was picked first.
  useEffect(() => {
    let live = true;
    newItemCollection(collections).then((id) => {
      if (live && id) setCollection((now) => (now === (collections[0]?.id ?? "") ? id : now));
    }, () => undefined);
    return () => { live = false; };
  }, []);
  const [folders, setFolders] = useState<FolderMode>("tags");
  const [duplicates, setDuplicates] = useState<DuplicateMode>("skip");
  const [preview, setPreview] = useState<ImportPreviewResult | undefined>();
  const [done, setDone] = useState<ImportCommitResult | undefined>();
  const [busy, setBusy] = useState<"preview" | "commit" | undefined>();
  const [error, setError] = useState("");
  /** Bumped by every change, so a preview still running for old inputs never lands on new ones. */
  const generation = useRef(0);

  const ids = sealed
    ? { path: "sealed-import-path", choose: "sealed-import-choose", unlockField: "sealed-import-passphrase", preview: "sealed-import-preview", run: "sealed-import-run", error: "sealed-import-error", message: "sealed-import-message" }
    : { path: "import-path", choose: "import-choose", unlockField: "import-password", preview: "import-preview", run: "import-commit", error: "import-error", message: "import-message" };

  const effectiveFormat: string = sealed ? SEALED_FORMAT : format;
  const usesPassword = sealed || PASSWORD_FORMATS.includes(format);
  const usesKeyFile = !sealed && KEY_FILE_FORMATS.includes(format);
  const ready = path.trim() !== "" && (!sealed || password !== "");

  const changed = () => {
    generation.current += 1;
    setPreview(undefined); setDone(undefined); setError("");
  };

  const source = (): ImportSource => ({
    format: effectiveFormat,
    path: path.trim(),
    ...(usesPassword && password !== "" ? { password } : {}),
    ...(usesKeyFile && keyFile.trim() !== "" ? { keyFile: keyFile.trim() } : {}),
    place: { collection: collection || undefined, folders, duplicates },
  });

  const choose = async (apply: (picked: string) => void) => {
    const picked = await guard(() => pickFile(), setError);
    if (picked) { apply(picked); changed(); }
  };

  const runPreview = async () => {
    const mine = generation.current;
    setBusy("preview"); setError(""); setDone(undefined);
    const res = await guard(() => migration.preview(source()), setError);
    setBusy(undefined);
    if (res && mine === generation.current) setPreview(res);
  };

  const runCommit = async () => {
    if (!preview) return;
    setBusy("commit"); setError("");
    const res = await guard(() => migration.commit(source()), setError);
    setBusy(undefined);
    if (res) {
      setPreview(undefined);
      setPassword("");
      setDone(res);
      onImported();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FormStack>
        {sealed ? null : (
          <Field label={T.format}>{(f) => (
            <Select<ImportFormat>
              {...f}
              data-testid="import-format"
              label={T.format}
              value={format}
              onChange={(v) => { setFormat(v); changed(); }}
              options={IMPORT_FORMATS.map((fmt) => ({ value: fmt, label: T.formats[fmt] ?? fmt }))}
            />
          )}</Field>
        )}
        <Field label={sealed ? T.sealedImportPath : T.filePath} note={sealed ? undefined : T.filePathNote}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid={ids.path} spellCheck={false} autoComplete="off" value={path} onChange={(e) => { setPath(e.target.value); changed(); }} />
            <Button variant="secondary" data-testid={ids.choose} onClick={() => void choose((p) => setPath(p))}>{T.choose}</Button>
          </div>
        )}</Field>
        {usesPassword ? (
          <Field label={sealed ? T.sealedImportPassword : T.password} note={sealed ? T.sealedImportNote : T.passwordNote}>{(f) => (
            <Input {...f} type="password" autoComplete="off" data-testid={ids.unlockField} value={password} onChange={(e) => { setPassword(e.target.value); changed(); }} />
          )}</Field>
        ) : null}
        {usesKeyFile ? (
          <Field label={T.keyFile} note={T.keyFileNote}>{(f) => (
            <div className="flex gap-2">
              <Input {...f} className="min-w-0 flex-1" data-testid="import-key-file" spellCheck={false} autoComplete="off" value={keyFile} onChange={(e) => { setKeyFile(e.target.value); changed(); }} />
              <Button variant="secondary" data-testid="import-key-file-choose" onClick={() => void choose((p) => setKeyFile(p))}>{T.choose}</Button>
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
              onChange={(v) => { setCollection(v); changed(); }}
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
            onChange={(v) => { setFolders(v); changed(); }}
            options={(["tags", "folder", "collections", "ignore"] as const).map((m) => ({ value: m, label: T.folderModes[m] ?? m }))}
          />
        )}</Field>
        <Field label={T.duplicateMode}>{(f) => (
          <Select<DuplicateMode>
            {...f}
            data-testid={sealed ? "sealed-import-duplicates" : "import-duplicates"}
            label={T.duplicateMode}
            value={duplicates}
            onChange={(v) => { setDuplicates(v); changed(); }}
            options={(["skip", "keep_both"] as const).map((m) => ({ value: m, label: T.duplicateModes[m] ?? m }))}
          />
        )}</Field>
      </FormStack>

      {error ? <Notice tone="bad" data-testid={ids.error}>{error}</Notice> : null}
      {preview ? (
        <div className="flex flex-col gap-3" data-testid={sealed ? "sealed-import-plan" : "import-plan"}>
          <Notice tone="info" data-testid={ids.message}>{T.summaryReady(preview.plan.to_save)}</Notice>
          <PlanView plan={preview.plan} />
          <ReportView report={preview.report} />
        </div>
      ) : null}
      {done ? (
        <div className="flex flex-col gap-3" data-testid={sealed ? "sealed-import-done" : "import-done"}>
          <Notice tone="ok" data-testid={ids.message}>{T.summaryDone(done.saved, done.skipped_present)}</Notice>
          {done.failed.length > 0 ? (
            <div className="rp-panel flex flex-col gap-2 p-4" data-testid="import-failed">
              <SectionTitle as="h3">{T.failedTitle}</SectionTitle>
              <Notice tone="warn">{T.failedCount(done.failed.length)}</Notice>
              <ul className="rp-muted m-0 list-disc pl-5 text-xs">
                {done.failed.slice(0, 20).map((entry, idx) => (
                  <li key={idx}>{refLabel(entry.source)}: {entry.reason}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {sealed ? null : <Notice tone="warn">{T.deleteSource}</Notice>}
          <ReportView report={done.report} />
        </div>
      ) : null}

      <div className="flex gap-2">
        <Button variant="secondary" data-testid={ids.preview} disabled={busy !== undefined || !ready} onClick={() => void runPreview()}>
          {busy === "preview" ? T.previewing : sealed ? T.sealedPreview : T.preview}
        </Button>
        <Button variant="primary" data-testid={ids.run} disabled={busy !== undefined || preview === undefined} onClick={() => void runCommit()}>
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
        <ul className="rp-muted m-0 list-disc pl-5 text-xs">
          {report.rejected.slice(0, 10).map((entry, idx) => (
            <li key={idx}>{refLabel(entry.item)}: {entry.reason}</li>
          ))}
        </ul>
      ) : null}
      {report.must_register_again.length > 0 ? (
        <ul className="rp-muted m-0 list-disc pl-5 text-xs">
          {report.must_register_again.slice(0, 10).map((entry, idx) => (
            <li key={idx}>{refLabel(entry.item)}: {entry.reason}</li>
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
  const [path, setPath] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ExportResult | undefined>();
  const [error, setError] = useState("");

  const choose = async () => {
    const picked = await guard(() => pickSave(), setError);
    if (picked) { setPath(picked); setDone(undefined); }
  };

  const run = async () => {
    setBusy(true); setError(""); setDone(undefined);
    const res = await guard(() => migration.exportSealed(path.trim(), passphrase, overwrite), setError);
    setBusy(false);
    setPassphrase("");
    if (res) setDone(res);
  };

  const left = done ? done.report.versions_left_out + done.report.not_carried.length : 0;

  return (
    <>
      <FormStack>
        <Field label={T.exportPath} note={T.exportPathNote}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid="sealed-export-path" spellCheck={false} autoComplete="off" value={path} onChange={(e) => { setPath(e.target.value); setDone(undefined); }} />
            <Button variant="secondary" data-testid="sealed-export-choose" onClick={() => void choose()}>{T.choosePath}</Button>
          </div>
        )}</Field>
        <Field label={T.passphrase} note={T.passphraseNote}>{(f) => (
          <Input {...f} data-testid="sealed-export-passphrase" type="password" autoComplete="new-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        )}</Field>
        <Checkbox label={T.overwrite} checked={overwrite} onChange={setOverwrite} />
      </FormStack>
      {error ? <Notice tone="bad" data-testid="sealed-export-error">{error}</Notice> : null}
      {done ? (
        <div className="flex flex-col gap-2" data-testid="sealed-export-done">
          <Notice tone="ok">{T.exportDone(done.report.items, done.bytes)}</Notice>
          {left > 0 ? <Notice tone="info">{T.exportNotCarried(done.report.versions_left_out, done.report.not_carried.length)}</Notice> : null}
        </div>
      ) : null}
      <div>
        <Button variant="secondary" data-testid="sealed-export-run" disabled={busy || path.trim() === "" || passphrase === ""} onClick={() => void run()}>
          {busy ? T.exporting : T.runExport}
        </Button>
      </div>
    </>
  );
}

/** Plain text on purpose: every secret is written unencrypted. The engine refuses without `confirm`; this view asks first. */
function PlainExport() {
  const guard = useVaultGuard();
  const [kind, setKind] = useState<PlaintextKind>("csv");
  const [path, setPath] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [askFirst, setAskFirst] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ExportResult | undefined>();
  const [error, setError] = useState("");

  const choose = async () => {
    const picked = await guard(() => pickSave(), setError);
    if (picked) { setPath(picked); setDone(undefined); }
  };

  const run = async () => {
    setAskFirst(false);
    setBusy(true); setError(""); setDone(undefined);
    const res = await guard(() => migration.exportPlaintext(kind, path.trim(), overwrite), setError);
    setBusy(false);
    if (res) setDone(res);
  };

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
            onChange={(v) => { setKind(v); setDone(undefined); }}
            options={(["csv", "cxf"] as const).map((k) => ({ value: k, label: T.plainKinds[k] ?? k }))}
          />
        )}</Field>
        <Field label={T.plainPath}>{(f) => (
          <div className="flex gap-2">
            <Input {...f} className="min-w-0 flex-1" data-testid="plain-path" spellCheck={false} autoComplete="off" value={path} onChange={(e) => { setPath(e.target.value); setDone(undefined); }} />
            <Button variant="secondary" data-testid="plain-choose" onClick={() => void choose()}>{T.choosePath}</Button>
          </div>
        )}</Field>
        <Checkbox label={T.overwrite} checked={overwrite} onChange={setOverwrite} />
      </FormStack>
      {error ? <Notice tone="bad" data-testid="plain-error">{error}</Notice> : null}
      {done ? <Notice tone="warn" data-testid="plain-done">{T.plainDone(done.report.items, done.bytes)}</Notice> : null}
      <div>
        <Button variant="danger" data-testid="plain-run" disabled={busy || path.trim() === ""} onClick={() => setAskFirst(true)}>
          {busy ? T.plainBusy : T.plainRun}
        </Button>
      </div>
      {askFirst ? (
        <ConfirmDialog
          danger
          title={T.plainWarnTitle}
          description={T.plainWarnBody}
          confirmLabel={T.plainWarnConfirm}
          cancelLabel={T.cancel}
          onConfirm={() => void run()}
          onCancel={() => setAskFirst(false)}
        />
      ) : null}
    </>
  );
}

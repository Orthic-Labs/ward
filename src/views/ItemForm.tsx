import { useEffect, useState } from "react";
import { Button, Checkbox, ConfirmDialog, Field, FormStack, Input, Notice, Select, Textarea } from "@rightkit/react-shell/react";
import { FIELD_LABELS, FORM, TEMPLATE_LABELS } from "../copy/form";
import { newItemCollection } from "../lib/defaults";
import { useVaultGuard } from "../lib/session";
import { checkItem, editItem, listTemplates, trashItem, type RecordTemplate, type TemplateField, type TemplateFieldKind } from "../lib/templates";
import { vault, type Collection, type ItemKind, type ItemMeta, type ItemSummary } from "../lib/vault";
import GeneratorDialog from "./GeneratorDialog";

interface FieldRow { key: number; name: string; value: string }

const INPUT_TYPES: Partial<Record<TemplateFieldKind, string>> = { date: "date", month: "month", url: "url", email: "email", phone: "tel" };

const labelFor = (name: string): string => FIELD_LABELS[name] ?? (name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
const templateNameOf = (t: RecordTemplate): string => TEMPLATE_LABELS[t.id] ?? t.id.replace(/_/g, " ");
const withRequired = (label: string, required: boolean): string => (required ? `${label} (${FORM.required})` : label);
/** Plain fields the engine writes itself, across every record type it knows. */
const managedNames = (list: readonly RecordTemplate[]): Set<string> => new Set(list.flatMap((t) => t.managed_fields));

/** The record type an item follows when it names none: its kind's own, or the login type for a new item. */
function defaultTemplateId(list: readonly RecordTemplate[], item?: ItemSummary): string {
  if (item) return list.find((t) => t.kind === item.kind)?.id ?? "";
  return list.find((t) => t.kind === "login")?.id ?? list[0]?.id ?? "";
}

/**
 * The rows for a record type's plain fields come first, one per field, even when empty. Rows that are not part of the
 * type stay after them, unchanged.
 */
function withTemplateRows(rows: readonly FieldRow[], fields: readonly TemplateField[]): FieldRow[] {
  let key = Math.max(-1, ...rows.map((r) => r.key));
  const plain = fields.filter((f) => !f.secret).map((f) => f.name);
  const fixed = plain.map((name) => rows.find((r) => r.name === name) ?? { key: ++key, name, value: "" });
  return [...fixed, ...rows.filter((r) => !plain.includes(r.name))];
}

/**
 * Create or edit an item. The record type sets which details and secrets it has. Secrets are typed or generated here
 * and sent once on Save; an existing secret is never loaded into the form (leave its box empty to keep it, tick Delete
 * to drop it). Typed values are state of this form only and go away with it, including when the vault locks.
 * Delete moves the item to Trash; it can be restored from there.
 */
export default function ItemForm({ item, collections, onCancel, onSaved }: { item?: ItemSummary; collections: readonly Collection[]; onCancel: () => void; onSaved: (saved?: ItemSummary) => void }) {
  const guard = useVaultGuard();
  const [templates, setTemplates] = useState<RecordTemplate[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [templateId, setTemplateId] = useState<string | undefined>(item?.meta.template);
  const [title, setTitle] = useState(item?.title ?? "");
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? "login");
  const [collection, setCollection] = useState(item?.collection ?? collections[0]?.id ?? "");

  // New items start in the default collection, unless another one was picked first.
  useEffect(() => {
    if (item) return;
    let live = true;
    newItemCollection(collections).then((id) => {
      if (live && id) setCollection((now) => (now === (collections[0]?.id ?? "") ? id : now));
    }, () => undefined);
    return () => { live = false; };
  }, []);
  const [username, setUsername] = useState(item?.username ?? "");
  const [origins, setOrigins] = useState(item?.origins.join("\n") ?? "");
  const [favorite, setFavorite] = useState(item?.meta.favorite ?? false);
  const [tagsText, setTagsText] = useState((item?.meta.tags ?? []).join(", "));
  const [folder, setFolder] = useState(item?.meta.folder ?? "");
  const [rows, setRows] = useState<FieldRow[]>(() => Object.entries(item?.fields ?? {}).map(([name, value], key) => ({ key, name, value })));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [extraSecrets, setExtraSecrets] = useState<string[]>([]);
  const [newSecretName, setNewSecretName] = useState("");
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [generatingFor, setGeneratingFor] = useState<string | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Load the record types once. The first one is chosen from the item, or the login type for a new item.
  useEffect(() => {
    let live = true;
    void (async () => {
      const list = await guard(listTemplates, setLoadError);
      if (!live || !list) return;
      const id = templateId ?? defaultTemplateId(list, item);
      const picked = list.find((t) => t.id === id);
      setTemplates(list);
      setTemplateId(id);
      setRows((all) => {
        const kept = all.filter((r) => !managedNames(list).has(r.name));
        return picked ? withTemplateRows(kept, picked.fields) : kept;
      });
      setReady(true);
    })();
    return () => { live = false; };
    // Loaded once per form. `item` and `guard` do not change while the form is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const template = templates.find((t) => t.id === templateId);
  const templateFields = template?.fields ?? [];
  const plainNames = new Set(templateFields.filter((f) => !f.secret).map((f) => f.name));
  const templateSecrets = templateFields.filter((f) => f.secret);
  const managed = managedNames(templates);
  // Secrets the engine marks hidden (files, recovery codes, one-time seeds) have their own blocks; a record type that
  // names one still lists it here, so it can be replaced or removed.
  const storedSecrets = item?.secret_fields ?? [];
  const hidden = new Set(item?.hidden_fields ?? []);
  const stored = storedSecrets.filter((name) => !hidden.has(name));
  const names = [...new Set([...templateSecrets.map((f) => f.name), ...stored, ...extraSecrets])];
  const requiredSecret = new Set(templateSecrets.filter((f) => f.required).map((f) => f.name));
  const generatable = (name: string): boolean => templateSecrets.find((f) => f.name === name)?.generate ?? false;

  // The first row for a plain field of the type is shown as that field; any other row is an extra detail. No rows
  // are listed before the record types are known, so the managed fields never show.
  const isFixed = (row: FieldRow) => plainNames.has(row.name) && rows.find((r) => r.name === row.name) === row;
  const fixedValue = (name: string) => rows.find((r) => r.name === name)?.value ?? "";
  const extraRows = ready ? rows.filter((r) => !isFixed(r)) : [];

  const addSecretField = () => {
    const clean = newSecretName.trim().toLowerCase().replace(/\s+/g, "_");
    if (!clean) { setError(FORM.secretNameMissing); return; }
    if (names.includes(clean)) return;
    setExtraSecrets((all) => [...all, clean]);
    setNewSecretName("");
    setError("");
  };

  const setFixed = (name: string, value: string) => setRows((all) => {
    const hit = all.find((r) => r.name === name);
    if (hit) return all.map((r) => (r === hit ? { ...r, value } : r));
    return [...all, { key: Math.max(-1, ...all.map((x) => x.key)) + 1, name, value }];
  });
  const setRow = (key: number, patch: Partial<FieldRow>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setDraft = (name: string, value: string) => setDrafts((all) => ({ ...all, [name]: value }));
  const toggleRemoved = (name: string, on: boolean) => setRemoved((all) => { const next = new Set(all); if (on) next.add(name); else next.delete(name); return next; });

  const chooseTemplate = (id: string) => {
    setTemplateId(id);
    const next = templates.find((t) => t.id === id);
    if (next) {
      setKind(next.kind);
      setRows((all) => withTemplateRows(all, next.fields));
    }
  };

  const onFail = (message: string) => setError(message.startsWith("conflict:") ? FORM.conflictError : message);

  const save = async () => {
    setError("");
    const named = rows.map((r) => ({ name: r.name.trim(), value: r.value }));
    if (named.some((r) => r.name === "" && r.value !== "")) { setError(FORM.detailNameMissing); return; }
    const seen = new Set<string>();
    for (const r of named) {
      if (r.name === "") continue;
      if (seen.has(r.name)) { setError(FORM.duplicateField); return; }
      seen.add(r.name);
    }
    if (named.some((r) => managed.has(r.name))) { setError(FORM.engineFieldReserved); return; }
    // The engine replaces an item's fields as a whole, so the fields it manages go back exactly as stored.
    const engineOwned = Object.fromEntries(Object.entries(item?.fields ?? {}).filter(([name]) => managed.has(name)));
    const fields = { ...engineOwned, ...Object.fromEntries(named.filter((r) => r.name !== "" && r.value !== "").map((r) => [r.name, r.value] as const)) };
    const setSecrets = Object.fromEntries(names.filter((n) => !removed.has(n) && (drafts[n] ?? "") !== "").map((n) => [n, drafts[n] as string] as const));
    const removeSecrets = [...removed].filter((n) => storedSecrets.includes(n));

    // Details that are not part of the record type, and the filing, are kept from the item; the engine replaces them as a whole.
    const previous: ItemMeta = item?.meta ?? {};
    const { template: _template, favorite: _favorite, tags: _tags, folder: _folder, ...kept } = previous;
    const tags = tagsText.split(",").map((t) => t.trim()).filter(Boolean);
    const meta: ItemMeta = {
      ...kept,
      ...(templateId ? { template: templateId } : {}),
      ...(favorite ? { favorite: true } : {}),
      ...(tags.length ? { tags } : {}),
      ...(folder.trim() ? { folder: folder.trim() } : {}),
    };
    const base = {
      collection, kind, title: title.trim(), origins: origins.split("\n").map((o) => o.trim()).filter(Boolean),
      fields, meta,
    };

    // The record type is checked before anything is written. Stored secrets this save keeps count as present.
    const keptSecrets = storedSecrets.filter((n) => !removed.has(n));
    const checked = await guard(() => checkItem({ kind: base.kind, meta, fields, secrets: setSecrets, stored: keptSecrets }), onFail);
    if (!checked) return;

    setBusy(true);
    const saved = item
      ? await guard(() => editItem(item, { ...base, username: username.trim(), set_secrets: setSecrets, remove_secrets: removeSecrets }), onFail)
      : await guard(() => vault.save({ ...base, ...(username.trim() ? { username: username.trim() } : {}), secrets: setSecrets }), onFail);
    setBusy(false);
    if (saved) { setDrafts({}); onSaved(saved); }
  };

  const trash = async () => {
    if (!item) return;
    setConfirmDelete(false);
    const done = await guard(() => trashItem(item.id), onFail);
    if (done) onSaved(undefined);
  };

  const templateOptions = [
    ...(templateId === "" ? [{ value: "", label: FORM.noRecordType }] : []),
    ...templates.map((t) => ({ value: t.id, label: templateNameOf(t) })),
    ...(templateId && !template ? [{ value: templateId, label: templateId.replace(/_/g, " ") }] : []),
  ];

  return (
    <>
      <form className="mx-auto flex max-w-xl flex-col gap-4" data-testid="item-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h1 className="m-0 text-xl font-semibold">{item ? FORM.edit : FORM.newItem}</h1>
        {loadError ? <Notice tone="bad" data-testid="item-load-error">{FORM.loadError}</Notice> : null}
        {!ready && !loadError ? <p className="rp-muted m-0 text-sm" data-testid="item-loading">{FORM.loading}</p> : null}
        <FormStack>
          <Field label={FORM.title}>{(f) => (<Input {...f} data-testid="item-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />)}</Field>
          {ready ? (
            <Field label={FORM.recordType} note={FORM.recordTypeNote}>{(f) => (<Select<string> {...f} data-testid="item-template" label={FORM.recordType} value={templateId ?? ""} onChange={chooseTemplate} options={templateOptions} />)}</Field>
          ) : null}
          <Field label={FORM.vault}>{(f) => (<Select {...f} data-testid="item-collection" label={FORM.vault} value={collection} onChange={setCollection} options={collections.map((c) => ({ value: c.id, label: c.name }))} />)}</Field>
          <Field label={FORM.username}>{(f) => (<Input {...f} data-testid="item-username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />)}</Field>
          <Field label={FORM.originsLabel} note={FORM.originsNote}>{(f) => (<Textarea {...f} data-testid="item-origins" rows={2} spellCheck={false} placeholder="https://" value={origins} onChange={(e) => setOrigins(e.target.value)} />)}</Field>
        </FormStack>
        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0" data-testid="item-filing">
          <div data-testid="item-favorite"><Checkbox label={FORM.favourite} checked={favorite} onChange={setFavorite} /></div>
          <Field label={FORM.tags} note={FORM.tagsNote}>{(f) => (<Input {...f} data-testid="item-tags" autoComplete="off" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />)}</Field>
          <Field label={FORM.folder}>{(f) => (<Input {...f} data-testid="item-folder" autoComplete="off" value={folder} onChange={(e) => setFolder(e.target.value)} />)}</Field>
        </fieldset>
        <fieldset className="m-0 flex flex-col gap-3 border-0 p-0" data-testid="item-secrets">
          <legend className="rp-muted p-0 text-sm font-medium">{FORM.secretsLabel}</legend>
          <p className="rp-faint m-0 text-sm">{FORM.secretsNote}</p>
          {names.length === 0 ? <p className="rp-faint m-0 text-sm" data-testid="item-secrets-empty">{FORM.secretsEmpty}</p> : null}
          {names.map((name) => {
            const exists = storedSecrets.includes(name);
            return (
              <div key={name} className="flex flex-col gap-1" data-testid={`secret-edit-${name}`}>
                <Field label={withRequired(labelFor(name), requiredSecret.has(name))} note={exists ? FORM.replaceNote : undefined}>{(f) => (
                  <div className="flex gap-2">
                    <Input {...f} data-testid={`secret-input-${name}`} className="rp-mono min-w-0 flex-1" type="password" autoComplete="new-password" spellCheck={false} disabled={removed.has(name)} value={drafts[name] ?? ""} onChange={(e) => setDraft(name, e.target.value)} placeholder={exists ? FORM.unchanged : ""} />
                    {generatable(name) ? <Button variant="secondary" data-testid={`secret-generate-${name}`} disabled={removed.has(name)} onClick={() => setGeneratingFor(name)}>{FORM.generate}</Button> : null}
                  </div>
                )}</Field>
                {exists ? <Checkbox label={FORM.removeSecret} checked={removed.has(name)} onChange={(on) => toggleRemoved(name, on)} /> : null}
              </div>
            );
          })}
          <div className="flex gap-2">
            <Input aria-label={FORM.secretName} data-testid="secret-new-name" className="w-48" placeholder={FORM.secretName} value={newSecretName} onChange={(e) => setNewSecretName(e.target.value)} />
            <Button variant="secondary" size="sm" data-testid="secret-add" disabled={newSecretName.trim() === ""} onClick={addSecretField}>{FORM.addSecret}</Button>
          </div>
        </fieldset>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" data-testid="item-details">
          <legend className="rp-muted p-0 text-sm font-medium">{FORM.detailsLabel}</legend>
          {templateFields.filter((f) => !f.secret).map((f) => (
            <Field key={f.name} label={withRequired(labelFor(f.name), f.required)}>{(p) => (
              f.kind === "multiline" ? (
                <Textarea {...p} data-testid={`field-input-${f.name}`} rows={3} value={fixedValue(f.name)} onChange={(e) => setFixed(f.name, e.target.value)} />
              ) : (
                <Input {...p} data-testid={`field-input-${f.name}`} className="min-w-0" type={INPUT_TYPES[f.kind] ?? "text"} inputMode={f.kind === "number" ? "numeric" : undefined} autoComplete="off" value={fixedValue(f.name)} onChange={(e) => setFixed(f.name, e.target.value)} />
              )
            )}</Field>
          ))}
          {ready && plainNames.size === 0 && extraRows.length === 0 ? <p className="rp-faint m-0 text-sm" data-testid="item-details-empty">{FORM.detailsEmpty}</p> : null}
          {extraRows.map((r) => (
            <div key={r.key} className="flex gap-2">
              <Input aria-label={FORM.fieldName} data-testid="field-name" className="w-40" value={r.name} onChange={(e) => setRow(r.key, { name: e.target.value })} />
              <Input aria-label={FORM.fieldValue} data-testid="field-value" className="min-w-0 flex-1" value={r.value} onChange={(e) => setRow(r.key, { value: e.target.value })} />
              <Button variant="ghost" aria-label={FORM.removeField} data-testid="field-remove" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>×</Button>
            </div>
          ))}
          <div><Button variant="secondary" size="sm" data-testid="field-add" onClick={() => setRows((all) => [...all, { key: Math.max(-1, ...all.map((x) => x.key)) + 1, name: "", value: "" }])}>{FORM.addField}</Button></div>
        </fieldset>
        {error ? <Notice tone="bad" data-testid="item-error">{error}</Notice> : null}
        <div className="flex gap-2">
          <Button variant="primary" type="submit" data-testid="item-save" disabled={busy || !ready || title.trim() === "" || collection === ""}>{FORM.save}</Button>
          <Button variant="ghost" data-testid="item-cancel" onClick={onCancel}>{FORM.cancel}</Button>
          {item ? <Button variant="ghost" className="ml-auto" data-testid="item-delete" onClick={() => setConfirmDelete(true)}>{FORM.moveToTrash}</Button> : null}
        </div>
      </form>
      {generatingFor ? <GeneratorDialog onUse={(value) => setDraft(generatingFor, value)} onClose={() => setGeneratingFor(undefined)} /> : null}
      {confirmDelete ? <ConfirmDialog title={FORM.trashTitle} description={FORM.trashBody} confirmLabel={FORM.moveToTrash} cancelLabel={FORM.cancel} onConfirm={() => void trash()} onCancel={() => setConfirmDelete(false)} /> : null}
    </>
  );
}

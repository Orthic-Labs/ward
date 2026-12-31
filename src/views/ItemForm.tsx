import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button, Checkbox, ConfirmDialog, Field, FormStack, Input, Notice, Select, Textarea } from "@rightkit/react-shell/react";
import { useVaultGuard, fieldInputMode, fieldInputType, fieldLabel, recordTypeOptions, scopeFor, useItemForm, type Collection, type FormDescription, type ItemEditError, type ItemSummary } from "@rightkit/vault-ui";
import { defaults, checkItem, editItem, listForms, listTemplates, trashItem, vault } from "../lib/clients";
import { ADDRESS_LABELS, FIELD_LABELS, FORM, TEMPLATE_LABELS } from "../copy/form";
import { ADDRESS_PARTS, addressField, addressIds, addressName, addressPart } from "../lib/addresses";
import { useUnsaved } from "../lib/unsaved";
import GeneratorDialog from "./GeneratorDialog";

/** The words for the first thing wrong with a form's field names. */
const EDIT_ERROR: Record<ItemEditError, string> = {
  name_missing: FORM.detailNameMissing,
  duplicate_name: FORM.duplicateField,
  reserved_name: FORM.engineFieldReserved,
};

/** Hides what is typed in a box of several lines, which no input type does. Both web views draw it. */
const HIDDEN_TEXT = { WebkitTextSecurity: "disc" } as CSSProperties;
const toggled = (set: ReadonlySet<string>, name: string): ReadonlySet<string> => {
  const next = new Set(set);
  if (!next.delete(name)) next.add(name);
  return next;
};
const labelFor = (name: string): string => fieldLabel(name, FIELD_LABELS);
const withRequired = (label: string, required: boolean): string => (required ? `${label} (${FORM.required})` : label);
/**
 * Create or edit an item. The record type sets which details and secrets it has. Secrets are typed or generated here
 * and sent once on Save; an existing secret is never loaded into the form (leave its box empty to keep it, tick Delete
 * to drop it). Typed values are state of this form only and go away with it, including when the vault locks.
 * Delete moves the item to Trash; it can be restored from there.
 */
export default function ItemForm({ item, collections, destination = "", renew = false, onCancel, onSaved, onRetry }: { item?: ItemSummary; collections: readonly Collection[]; /** The list a new item is made from: it starts with that type or in that vault. */ destination?: string; /** Opens with the generator, for a new password. */ renew?: boolean; onCancel: () => void; onSaved: (saved?: ItemSummary) => void; /** Opens the form anew after it could not load. */ onRetry: () => void }) {
  const guard = useVaultGuard();
  const { touch, clear, leave } = useUnsaved();
  // Nothing is unsaved once the form is gone, whatever closed it.
  useEffect(() => clear, [clear]);
  const scope = useMemo(() => scopeFor(destination), [destination]);
  // The typed values, the record types, the checked save and the move to trash are @rightkit/vault-ui's.
  const {
    templates, templateId, ready, loadError, title, username, origins, favorite, tagsText, folder, drafts, newSecretName,
    removed, generatingFor, confirmDelete, error, collection, canSave,
    plainFields, plainNames, storedSecrets, secretNames: names, isRequiredSecret, isGeneratable, extraRows,
    setTitle, setUsername, setOrigins, setFavorite, setTagsText, setFolder, setCollection, chooseTemplate, fixedValue, setFixed,
    setRow, removeRow, addRow, setDraft, toggleRemoved, setNewSecretName, addSecretField, openGenerator, closeGenerator,
    askDelete, cancelDelete, save, trash,
  } = useItemForm({
    guard,
    client: { listTemplates, checkItem, editItem, trashItem },
    save: vault.save,
    defaults: scope.collection === undefined ? defaults : { ...defaults, newItemCollection: () => Promise.resolve(scope.collection) },
    collections,
    item,
    ...(renew ? { generateFor: "password" } : {}),
    onSaved,
    words: { secretNameMissing: FORM.secretNameMissing, conflict: FORM.conflictError, edit: EDIT_ERROR },
  });

  // Once the record types are read, and before anything is typed.
  const started = useRef(item !== undefined);
  useEffect(() => {
    if (started.current || !ready) return;
    started.current = true;
    // A passkey cannot be made by hand, so its list starts an ordinary login.
    const type = templates.find((t) => t.kind !== "passkey" && scope.kinds?.includes(t.kind));
    if (type) chooseTemplate(type.id);
  }, [ready, templates, scope, chooseTemplate]);

  // Whether this type of record has a user name or websites is the core's to say. What an item holds is always shown.
  const [forms, setForms] = useState<readonly FormDescription[]>([]);
  useEffect(() => void guard(listForms, () => undefined).then((all) => { if (all) setForms(all); }), [guard]);
  const fits = forms.find((f) => f.template === templateId);
  // Notes, recovery codes and keys keep their line breaks: a one-line box would join them.
  const manyLines = new Set(templates.find((t) => t.id === templateId)?.fields.filter((f) => f.secret && f.kind === "multiline").map((f) => f.name));
  // A note is written in the open; the rest is hidden until it is asked for.
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set(["note"]));
  // A passkey is made by a website or an app, never typed in.
  const templateOptions = recordTypeOptions(templates, templateId, TEMPLATE_LABELS, FORM.noRecordType).filter((o) => (o.value !== "passkey" || item?.kind === "passkey") && (o.value !== "type_definition" || templateId === "type_definition"));
  // An address has boxes of its own; whatever else is stored beside the type's fields stays a row.
  const otherRows = extraRows.filter((r) => !addressPart(r.name));
  const stored = addressIds(extraRows.map((r) => r.name));
  const addresses = stored.length > 0 ? stored : fits?.addresses ? ["home"] : [];
  const fixed = item !== undefined && fits?.editable === false;
  // Open at once where the item is filed already, so that nothing it holds is out of sight.
  // A name some imports leave on an item. Offered only where there is one: the folder is chosen above.
  const [imported] = useState(() => item !== undefined && folder !== "");
  const [filed] = useState(() => item !== undefined && (favorite || tagsText !== "" || folder !== ""));

  return (
    <>
      <form className="mx-auto flex w-full max-w-xl flex-col gap-4 px-5" data-testid="item-form" onInput={() => touch()} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h1 className="m-0 text-xl font-semibold">{item ? FORM.edit : FORM.newItem}</h1>
        {loadError ? <Notice tone="bad" data-testid="item-load-error" action={<Button variant="secondary" size="sm" data-testid="item-load-again" onClick={onRetry}>{FORM.loadAgain}</Button>}>{FORM.loadError}</Notice> : null}
        {!ready && !loadError ? <p className="rp-muted m-0 text-sm" data-testid="item-loading">{FORM.loading}</p> : null}
        <FormStack>
          {ready && !fixed ? (
            <Field label={FORM.recordType} note={FORM.recordTypeNote}>{(f) => (<Select<string> {...f} data-testid="item-template" label={FORM.recordType} value={templateId ?? ""} onChange={chooseTemplate} options={templateOptions} />)}</Field>
          ) : null}
          <Field label={withRequired(FORM.title, true)}>{(f) => (<Input {...f} data-testid="item-title" autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} />)}</Field>
          {fits?.websites !== false || origins !== "" ? <Field label={FORM.originsLabel} note={FORM.originsNote}>{(f) => (<Textarea {...f} data-testid="item-origins" rows={2} spellCheck={false} placeholder="https://" value={origins} onChange={(e) => setOrigins(e.target.value)} />)}</Field> : null}
          {fits?.username !== false || username !== "" ? <Field label={FORM.username}>{(f) => (<Input {...f} data-testid="item-username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />)}</Field> : null}
        </FormStack>
        {fixed ? <p className="rp-muted m-0 text-sm" data-testid="item-fixed">{FORM.madeElsewhere}</p> : <><fieldset className="m-0 flex flex-col gap-3 border-0 p-0" data-testid="item-secrets">
          <legend className="rp-muted p-0 text-sm font-medium">{FORM.secretsLabel}</legend>
          <p className="rp-faint m-0 text-sm">{FORM.secretsNote}</p>
          {names.length === 0 ? <p className="rp-faint m-0 text-sm" data-testid="item-secrets-empty">{FORM.secretsEmpty}</p> : null}
          {names.map((name) => {
            const exists = storedSecrets.includes(name);
            return (
              <div key={name} className="flex flex-col gap-1" data-testid={`secret-edit-${name}`}>
                <Field label={withRequired(labelFor(name), isRequiredSecret(name))} note={exists ? FORM.replaceNote : undefined}>{(f) => (
                  <div className="flex gap-2">
                    {manyLines.has(name) ? (
                      <Textarea {...f} data-testid={`secret-input-${name}`} className="rp-mono min-w-0 flex-1" rows={5} style={shown.has(name) ? undefined : HIDDEN_TEXT} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={removed.has(name)} value={drafts[name] ?? ""} onChange={(e) => setDraft(name, e.target.value)} placeholder={exists ? FORM.unchanged : ""} />
                    ) : (
                      <Input {...f} data-testid={`secret-input-${name}`} className="rp-mono min-w-0 flex-1" type="password" autoComplete="new-password" spellCheck={false} disabled={removed.has(name)} value={drafts[name] ?? ""} onChange={(e) => setDraft(name, e.target.value)} placeholder={exists ? FORM.unchanged : ""} />
                    )}
                    {manyLines.has(name) && drafts[name] ? <Button variant="ghost" data-testid={`secret-show-${name}`} aria-pressed={shown.has(name)} onClick={() => setShown(toggled(shown, name))}>{shown.has(name) ? FORM.hide : FORM.show}</Button> : null}
                    {isGeneratable(name) ? <Button variant="secondary" data-testid={`secret-generate-${name}`} disabled={removed.has(name)} onClick={() => openGenerator(name)}>{FORM.generate}</Button> : null}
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
          {plainFields.map((f) => (
            <Field key={f.name} label={withRequired(labelFor(f.name), f.required)}>{(p) => (
              f.kind === "multiline" ? (
                <Textarea {...p} data-testid={`field-input-${f.name}`} rows={3} value={fixedValue(f.name)} onChange={(e) => setFixed(f.name, e.target.value)} />
              ) : (
                <Input {...p} data-testid={`field-input-${f.name}`} className="min-w-0" type={fieldInputType(f.kind)} inputMode={fieldInputMode(f.kind)} autoComplete="off" value={fixedValue(f.name)} onChange={(e) => setFixed(f.name, e.target.value)} />
              )
            )}</Field>
          ))}
          {ready && plainNames.size === 0 && otherRows.length === 0 ? <p className="rp-faint m-0 text-sm" data-testid="item-details-empty">{FORM.detailsEmpty}</p> : null}
          {addresses.map((id) => (
            <fieldset key={id} className="m-0 flex flex-col gap-3 border-0 p-0" data-testid={`address-${id}`}>
              <legend className="rp-muted p-0 pt-2 text-sm font-medium">{addressName(id)}</legend>
              {ADDRESS_PARTS.map((part) => (
                <Field key={part} label={ADDRESS_LABELS[part]} note={part === "country" ? ADDRESS_LABELS.countryNote : undefined}>{(p) => (
                  <Input {...p} data-testid={`address-${id}-${part}`} autoComplete="off" maxLength={part === "country" ? 2 : undefined} value={fixedValue(addressField(id, part))} onChange={(e) => setFixed(addressField(id, part), e.target.value)} />
                )}</Field>
              ))}
            </fieldset>
          ))}
          {otherRows.map((r) => (
            <div key={r.key} className="flex gap-2">
              <Input aria-label={FORM.fieldName} data-testid="field-name" className="w-40" value={r.name} onChange={(e) => setRow(r.key, { name: e.target.value })} />
              <Input aria-label={FORM.fieldValue} data-testid="field-value" className="min-w-0 flex-1" value={r.value} onChange={(e) => setRow(r.key, { value: e.target.value })} />
              <Button variant="ghost" aria-label={FORM.removeField} data-testid="field-remove" onClick={() => removeRow(r.key)}>×</Button>
            </div>
          ))}
          <div><Button variant="secondary" size="sm" data-testid="field-add" onClick={addRow}>{FORM.addField}</Button></div>
        </fieldset></>}
        <details open={filed} data-testid="item-filing">
          <summary className="rp-muted cursor-pointer text-sm font-medium">{FORM.filing}</summary>
          <div className="flex flex-col gap-3 pt-3">
            <Field label={FORM.vault}>{(f) => (<Select {...f} data-testid="item-collection" label={FORM.vault} value={collection} onChange={setCollection} options={collections.map((c) => ({ value: c.id, label: c.name }))} />)}</Field>
            <div data-testid="item-favorite"><Checkbox label={FORM.favourite} checked={favorite} onChange={setFavorite} /></div>
            <Field label={FORM.tags} note={FORM.tagsNote}>{(f) => (<Input {...f} data-testid="item-tags" autoComplete="off" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />)}</Field>
            {imported ? <Field label={FORM.folder}>{(f) => (<Input {...f} data-testid="item-folder" autoComplete="off" value={folder} onChange={(e) => setFolder(e.target.value)} />)}</Field> : null}
          </div>
        </details>
        {error ? <Notice tone="bad" data-testid="item-error">{error}</Notice> : null}
        <div className="wd-form-foot flex gap-2">
          <Button variant="primary" type="submit" data-testid="item-save" disabled={!canSave}>{FORM.save}</Button>
          <Button variant="ghost" data-testid="item-cancel" onClick={() => leave(onCancel)}>{FORM.cancel}</Button>
          {item ? <Button variant="ghost" className="ml-auto" data-testid="item-delete" onClick={askDelete}>{FORM.moveToTrash}</Button> : null}
        </div>
      </form>
      {generatingFor ? <GeneratorDialog onUse={(value) => { setDraft(generatingFor, value); touch(); }} onClose={closeGenerator} /> : null}
      {confirmDelete ? <ConfirmDialog title={FORM.trashTitle} description={FORM.trashBody} confirmLabel={FORM.moveToTrash} cancelLabel={FORM.cancel} onConfirm={() => void trash()} onCancel={cancelDelete} /> : null}
    </>
  );
}

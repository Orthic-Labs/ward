// Background worker: the only part of the extension that talks to the native host.
//
// The rules live in @rightkit/vault-extension-core: where a fill may go (checkFillFrame, frameChanged), the lockdown state
// (next, guard, unchanged), the one pending capture (PendingStore), the update proposal, the page report (parsePageReport),
// the login form and its fields (chooseLogin), the form of a kind (formOfKind), and the card and address plans
// (planCardFill, planAddressFill, planOnPage). This file reads the browser, calls the host, and delivers a plan's steps to
// the page. It decides nothing itself.
//
// Rules (02_Architecture.md F.2, 05_Implementation.md W2-06 and W4-07):
// - Origin, tab, frame and document come from the browser (webNavigation, sender), never from a page or a message body.
// - Fill starts only from the extension's own popup (a user gesture), never by a page or on load.
// - Every fill, reveal, list, capture and save first asks the engine, through the host, whether an agent session is active
//   (the lockdown). An agent session, or no confirmation, refuses the operation. Nothing is cached across operations.
// - Navigation, frame, focus and lockdown are re-verified after the host answers and before anything is delivered.
// - Secrets live only in local variables of one call, plus one pending captured login in memory (PendingStore).
// - No chrome.storage, no remote code, no eval.
import {
  banner,
  checkFillFrame,
  chooseLogin,
  formOfKind,
  frameChanged,
  guard,
  INITIAL,
  MAX_FIELDS,
  mustPurge,
  next,
  PendingStore,
  parsePageReport,
  planAddressFill,
  planCardFill,
  planOnPage,
  proposeOrigin,
  proposeUpdate,
  tabAgreesWithTop,
  unchanged,
  userNameKeyOnPage,
  validCaptureFields,
} from "@rightkit/vault-extension-core";
import type {
  AddressSelection,
  CardSelection,
  FillPlan,
  FillTarget,
  FormKind,
  FrameSnapshot,
  LockEvent,
  LockState,
  Operation,
  PageReport,
  Summary,
} from "@rightkit/vault-extension-core";
import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";

const api: ExtApi = globalThis.browser ?? globalThis.chrome;

const HOST = "com.rightpass.vault";
const PROTOCOL = 1;
const REQUEST_TIMEOUT_MS = 15000;
const POLL_ALARM = "rp-lock-poll";
const POLL_MINUTES = 0.5;
const MAX_MATCHES = 50;
const MAX_CHOICES = 50;
const MAX_ITEM_ID = 128;
// A card or an identity is asked for in the app; the extension asks again while the owner has not answered.
const APPROVAL_WAIT_MS = 120000;
const APPROVAL_POLL_MS = 1000;

class Refused extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

// A monotonic clock for the freshness rules. It restarts with the worker, as does every state that uses it.
function now(): number {
  return performance.now();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- native host ------------------------------------------------------------------------------------------------

interface Inflight {
  resolve: (result: Record<string, unknown>) => void;
  reject: (error: Refused) => void;
  timer: ReturnType<typeof setTimeout>;
}

let port: ExtPort | null = null;
const inflight = new Map<string, Inflight>();
const pending = new PendingStore();
let lockState: LockState = INITIAL;

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function failAll(code: string): void {
  for (const [id, entry] of inflight) {
    clearTimeout(entry.timer);
    entry.reject(new Refused(code));
    inflight.delete(id);
  }
}

function clearBadge(tabId: number): void {
  api.action.setBadgeText({ tabId, text: "" }).catch(() => {});
}

function dropAllPending(): void {
  for (const tabId of pending.clear()) clearBadge(tabId);
}

function onHostMessage(message: unknown): void {
  if (typeof message !== "object" || message === null) return;
  const m = message as { v?: unknown; id?: unknown; ok?: unknown; result?: unknown; error?: { code?: unknown } };
  if (m.v !== PROTOCOL || typeof m.id !== "string") return;
  const entry = inflight.get(m.id);
  if (!entry) return; // stale or unsolicited: ignored
  inflight.delete(m.id);
  clearTimeout(entry.timer);
  if (m.ok === true && typeof m.result === "object" && m.result !== null) {
    entry.resolve(m.result as Record<string, unknown>);
  } else {
    entry.reject(new Refused(typeof m.error?.code === "string" ? m.error.code : "host_error"));
  }
}

function connect(): ExtPort {
  if (port) return port;
  const p = api.runtime.connectNative(HOST);
  p.onMessage.addListener(onHostMessage);
  p.onDisconnect.addListener(() => {
    if (port === p) port = null;
    failAll("host_unavailable");
    // The host went away (vault lock, engine stop, uninstall): nothing can be confirmed and no secret outlives it.
    applyLock({ type: "host_lost" });
  });
  port = p;
  return p;
}

function hostCall(method: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const id = randomId();
    const timer = setTimeout(() => {
      inflight.delete(id);
      reject(new Refused("timeout"));
    }, REQUEST_TIMEOUT_MS);
    inflight.set(id, { resolve, reject, timer });
    try {
      connect().postMessage({ v: PROTOCOL, id, method, params });
    } catch {
      clearTimeout(timer);
      inflight.delete(id);
      reject(new Refused("host_unavailable"));
    }
  });
}

// ---- lockdown ---------------------------------------------------------------------------------------------------

function applyLock(event: LockEvent): LockState {
  const before = lockState;
  lockState = next(before, event);
  if (mustPurge(lockState)) dropAllPending();
  if (lockState.kind !== before.kind) {
    api.action.setBadgeText({ text: lockState.kind === "locked" ? "LOCK" : lockState.kind === "unconfirmed" ? "!" : "" }).catch(() => {});
    void broadcastLock(lockState.kind);
  }
  return lockState;
}

async function broadcastLock(state: LockState["kind"]): Promise<void> {
  let tabs: ExtTab[];
  try {
    tabs = await api.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (tab.id !== undefined) api.tabs.sendMessage(tab.id, { type: "rp:lock", state }, { frameId: 0 }).catch(() => {});
  }
}

// Ask the engine now. The request's own send time stamps the answer. Any failure, in any form, is "unconfirmed".
async function confirm(): Promise<LockState> {
  const sentAt = now();
  try {
    const raw = await hostCall("lockdown", {});
    return applyLock({ type: "reply", raw, at: sentAt });
  } catch (error) {
    return applyLock({ type: "failure", code: error instanceof Refused ? error.code : "failed" });
  }
}

// A fresh confirmation, and the verdict on it. Throws Refused("locked") or Refused("unconfirmed").
async function requireOpen(operation: Operation): Promise<LockState> {
  const state = await confirm();
  const verdict = guard(state, operation, now());
  if (!verdict.allow) throw new Refused(verdict.reason);
  return state;
}

// ---- what the browser says about the page -----------------------------------------------------------------------

async function snapshot(tabId: number, frameId: number): Promise<FrameSnapshot> {
  const frame = await api.webNavigation.getFrame({ tabId, frameId });
  if (!frame) throw new Refused("no_frame");
  return {
    tabId,
    frameId,
    parentFrameId: frame.parentFrameId,
    documentId: frame.documentId ?? null,
    documentLifecycle: frame.documentLifecycle ?? null,
    url: frame.url,
    errorOccurred: frame.errorOccurred === true,
  };
}

// The place a fill would go, as the browser reports it now: the top frame of the tab, active, https, with a document id,
// agreeing with the tab. Only the top frame (frame 0) is offered to the host.
async function fillTarget(tabId: number): Promise<FillTarget> {
  if (!Number.isInteger(tabId)) throw new Refused("bad_tab");
  const top = await snapshot(tabId, 0);
  const verdict = checkFillFrame(top, top, []);
  if (!verdict.ok) throw new Refused(verdict.reason);
  const tab = await api.tabs.get(tabId);
  if (!tabAgreesWithTop(tab, top)) throw new Refused(tab.status !== undefined && tab.status !== "complete" ? "page_loading" : "navigated");
  return verdict.target;
}

async function requireActiveTab(tabId: number): Promise<void> {
  const [active] = await api.tabs.query({ active: true, lastFocusedWindow: true });
  if (!active || active.id !== tabId) throw new Refused("focus_changed");
}

function pageParams(target: FillTarget): Record<string, unknown> {
  return { origin: target.origin, top_origin: target.topOrigin, frame_id: target.frameId };
}

// ---- the page's forms, as the content script reports them ---------------------------------------------------------

// The reply is data: the core checks every field by type and size (parsePageReport) before any rule sees it.
async function describePage(tabId: number, documentId: string): Promise<PageReport> {
  const reply = (await api.tabs.sendMessage(tabId, { type: "rp:describe" }, { documentId })) as { ok?: unknown; result?: unknown } | undefined;
  const report = reply && reply.ok === true ? parsePageReport(reply.result) : null;
  if (report === null) throw new Refused("describe_failed");
  return report;
}

// Refuses before any secret is asked for when no form on the page is of a kind this fill takes and passes the core's own
// guard for its place. Without it the owner would be asked for a card or an identity the page could never take.
function requireFormOfKind(page: PageReport, target: FillTarget, kinds: readonly FormKind[], refusal: string): void {
  const verdict = formOfKind(page, target, kinds, refusal);
  if (!verdict.ok) throw new Refused(verdict.reason);
}

// The login form a password fill goes to, as the core chooses it from this description. Any refusal is the core's reason.
function loginOrRefuse(page: PageReport, target: FillTarget): { formId: string; passwordKey: string; usernameKey: string | null } {
  const verdict = chooseLogin(page, target);
  if (!verdict.ok) throw new Refused(verdict.reason);
  return verdict;
}

// The formId the capture gives the submitted form. The core's rule for a password in a form applies to it.
const CAPTURE_FORM = "submitted";

// The user name of a submitted login. The core chooses the field from the submitted form's own description, and only the
// text the content script sent for that field is kept. A malformed description or value refuses the capture.
function captureUsername(message: Record<string, unknown>): string {
  const report = parsePageReport({
    viewport: message.viewport,
    forms: [{ formId: CAPTURE_FORM, formAction: null, fields: message.fields }],
    documentOrder: message.documentOrder,
  });
  if (report === null || typeof message.passwordKey !== "string") throw new Refused("bad_message");
  const sent = message.values;
  if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new Refused("bad_message");
  const key = userNameKeyOnPage(report, CAPTURE_FORM, message.passwordKey);
  if (key === null) return "";
  const found = Object.entries(sent).slice(0, MAX_FIELDS).find(([name]) => name === key);
  const value = found?.[1];
  return typeof value === "string" ? value : "";
}

// Writes the plan's field values in the page. The values leave this process only here, at delivery.
async function deliver(tabId: number, target: FillTarget, plan: FillPlan): Promise<void> {
  const steps = plan.steps.map((step) => ({ fieldKey: step.fieldKey, value: step.value.reveal() }));
  const reply = (await api.tabs.sendMessage(
    tabId,
    { type: "rp:write", origin: target.origin, formId: plan.binding.formId, steps },
    { documentId: target.documentId },
  )) as { ok?: unknown; reason?: unknown } | undefined;
  if (!reply || reply.ok !== true) throw new Refused(typeof reply?.reason === "string" ? reply.reason : "fill_failed");
}

// ---- host answers that are not secrets, checked before use -------------------------------------------------------

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function validItemId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ITEM_ID;
}

// ---- operations -------------------------------------------------------------------------------------------------

interface Choice {
  id: string;
  title: string;
  label: string;
  address: string | null;
}

async function choicesOf(target: FillTarget, kind: "card" | "identity"): Promise<Choice[]> {
  const found = await hostCall("profiles", { ...pageParams(target), kind });
  return (Array.isArray(found.items) ? found.items : []).slice(0, MAX_CHOICES).map((i: Record<string, unknown>) => ({
    id: String(i.id),
    title: String(i.title ?? ""),
    label: String(i.label ?? ""),
    address: typeof i.address === "string" ? i.address : null,
  }));
}

async function popupState(tabId: number): Promise<Record<string, unknown>> {
  const lock = await confirm();
  const verdict = guard(lock, "list", now());
  const out: Record<string, unknown> = {
    lock: verdict.allow ? "open" : banner(lock),
    exists: false,
    unlocked: false,
    origin: null,
    matches: [],
    cards: [],
    addresses: [],
    pending: null,
  };
  if (!verdict.allow) return out;
  const status = await hostCall("status", {});
  out.exists = status.exists === true;
  out.unlocked = status.unlocked === true;
  if (!out.unlocked) return out;
  const target = await fillTarget(tabId);
  out.origin = target.origin;
  const found = await hostCall("matches", pageParams(target));
  const items: Summary[] = (Array.isArray(found.items) ? found.items : []).slice(0, MAX_MATCHES).map((i: Record<string, unknown>) => ({
    id: String(i.id),
    title: String(i.title ?? ""),
    username: String(i.username ?? ""),
  }));
  out.matches = items;
  out.cards = await choicesOf(target, "card");
  out.addresses = await choicesOf(target, "identity");
  const captured = pending.get(tabId, now(), target.origin);
  if (captured) {
    const update = proposeUpdate(captured.username, items);
    out.pending = { username: captured.username, updateId: update ? update.id : null, updateTitle: update ? update.title : null };
  } else {
    clearBadge(tabId);
  }
  return out;
}

async function fillLogin(tabId: number, itemId: unknown): Promise<void> {
  if (typeof itemId !== "string" || itemId.length === 0 || itemId.length > 128) throw new Refused("bad_item");
  const first = await requireOpen("fill");
  await requireActiveTab(tabId);
  const before = await fillTarget(tabId);
  // Refuses before any secret is asked for when the page has no login form the core accepts here.
  loginOrRefuse(await describePage(tabId, before.documentId), before);
  let secret: Record<string, unknown> | null = await hostCall("fill", { ...pageParams(before), item_id: itemId });
  try {
    // The host took time. The agent may have started, and the page may not be the page we asked about any more.
    const second = await requireOpen("fill");
    if (!unchanged(first, second)) throw new Refused("locked");
    await requireActiveTab(tabId);
    const after = await fillTarget(tabId);
    const changed = frameChanged(before, after);
    if (changed !== null) throw new Refused(changed);
    const password = secret.password;
    if (typeof password !== "string" || password === "") throw new Refused("no_secret");
    // The core chooses the login form, its password field and its user name field from a fresh description of this
    // document; the content script only confirms that the same handles still name the same place.
    const login = loginOrRefuse(await describePage(tabId, after.documentId), after);
    const reply = (await api.tabs.sendMessage(
      tabId,
      {
        type: "rp:fill",
        origin: after.origin,
        formId: login.formId,
        passwordKey: login.passwordKey,
        usernameKey: login.usernameKey,
        username: String(secret.username ?? ""),
        password,
      },
      { documentId: after.documentId },
    )) as { ok?: unknown; reason?: unknown } | undefined;
    if (!reply || reply.ok !== true) throw new Refused(typeof reply?.reason === "string" ? reply.reason : "fill_failed");
  } finally {
    secret = null; // best effort: strings cannot be wiped, the reference is dropped
  }
}

// Asks the host for the one item the person picked, again while the owner has not answered in the app. Each ask is a new
// lockdown check and a new frame check: a lock, a focus change or a moved page stops the wait.
async function revealWhenApproved(tabId: number, before: FillTarget, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const deadline = now() + APPROVAL_WAIT_MS;
  for (;;) {
    try {
      return await hostCall("profile_fill", params);
    } catch (error) {
      if (!(error instanceof Refused) || error.code !== "approval_pending") throw error;
      if (now() >= deadline) throw new Refused("approval_timeout");
    }
    await sleep(APPROVAL_POLL_MS);
    await requireOpen("reveal");
    await requireActiveTab(tabId);
    const again = await fillTarget(tabId);
    const changed = frameChanged(before, again);
    if (changed !== null) throw new Refused(changed);
  }
}

async function fillCard(tabId: number, itemId: unknown, withCode: unknown): Promise<void> {
  if (!validItemId(itemId)) throw new Refused("bad_item");
  if (typeof withCode !== "boolean") throw new Refused("bad_message");
  const first = await requireOpen("reveal");
  await requireActiveTab(tabId);
  const before = await fillTarget(tabId);
  const pageBefore = await describePage(tabId, before.documentId);
  requireFormOfKind(pageBefore, before, ["card"], "not_card_form");
  let card: Record<string, unknown> | null = await revealWhenApproved(tabId, before, {
    ...pageParams(before),
    kind: "card",
    item_id: itemId,
    cvc: withCode,
  });
  try {
    const second = await requireOpen("reveal");
    if (!unchanged(first, second)) throw new Refused("locked");
    await requireActiveTab(tabId);
    const after = await fillTarget(tabId);
    const changed = frameChanged(before, after);
    if (changed !== null) throw new Refused(changed);
    const pageAfter = await describePage(tabId, after.documentId);
    const still = await fillTarget(tabId);
    if (frameChanged(before, still) !== null) throw new Refused("navigated");
    const selection: CardSelection = {
      id: itemId,
      holder: textOf(card.holder),
      number: textOf(card.number),
      expiryMonth: textOf(card.expiry_month),
      expiryYear: textOf(card.expiry_year),
      cvc: textOf(card.cvc),
      cvcSelected: withCode,
    };
    const verdict = planOnPage(pageBefore, pageAfter, still, (input) => planCardFill(input, selection, CARD_LABELS));
    if (!verdict.ok) throw new Refused(verdict.reason);
    await deliver(tabId, still, verdict.plan);
  } finally {
    card = null; // the number and the code are dropped with the reference
  }
}

async function fillAddress(tabId: number, itemId: unknown, addressId: unknown): Promise<void> {
  if (!validItemId(itemId)) throw new Refused("bad_item");
  if (addressId !== undefined && addressId !== null && !validItemId(addressId)) throw new Refused("bad_item");
  const address = typeof addressId === "string" ? addressId : null;
  const first = await requireOpen("reveal");
  await requireActiveTab(tabId);
  const before = await fillTarget(tabId);
  const pageBefore = await describePage(tabId, before.documentId);
  requireFormOfKind(pageBefore, before, ["address", "card"], "not_address_form");
  const params: Record<string, unknown> = { ...pageParams(before), kind: "identity", item_id: itemId, cvc: false };
  if (address !== null) params.address = address;
  let who: Record<string, unknown> | null = await revealWhenApproved(tabId, before, params);
  try {
    const second = await requireOpen("reveal");
    if (!unchanged(first, second)) throw new Refused("locked");
    await requireActiveTab(tabId);
    const after = await fillTarget(tabId);
    const changed = frameChanged(before, after);
    if (changed !== null) throw new Refused(changed);
    const pageAfter = await describePage(tabId, after.documentId);
    const still = await fillTarget(tabId);
    if (frameChanged(before, still) !== null) throw new Refused("navigated");
    const selection: AddressSelection = {
      id: address ?? itemId,
      values: {
        fullName: textOf(who.full_name),
        givenName: "",
        familyName: "",
        organization: "",
        line1: textOf(who.line1),
        line2: textOf(who.line2),
        city: textOf(who.city),
        region: textOf(who.region),
        postalCode: textOf(who.postal_code),
        country: textOf(who.country),
        email: textOf(who.email),
        phone: textOf(who.phone),
      },
    };
    const verdict = planOnPage(pageBefore, pageAfter, still, (input) => planAddressFill(input, selection, ADDRESS_LABELS));
    if (!verdict.ok) throw new Refused(verdict.reason);
    await deliver(tabId, still, verdict.plan);
  } finally {
    who = null;
  }
}

async function saveCaptured(tabId: number, updateId: unknown): Promise<void> {
  try {
    await requireOpen("save");
    await requireActiveTab(tabId);
    const target = await fillTarget(tabId);
    const captured = pending.get(tabId, now(), target.origin);
    if (!captured) throw new Refused("nothing_to_save"); // saved under the origin it was typed on, or not at all
    const params: Record<string, unknown> = { ...pageParams(target), username: captured.username, password: captured.password };
    if (typeof updateId === "string" && updateId.length > 0) params.item_id = updateId;
    await hostCall("capture", params);
  } finally {
    if (pending.drop(tabId)) clearBadge(tabId);
  }
}

// ---- messages ---------------------------------------------------------------------------------------------------

function fromPopup(sender: ExtMessageSender): boolean {
  return sender.id === api.runtime.id && !sender.tab && typeof sender.url === "string" && sender.url === api.runtime.getURL("popup.html");
}

function fromTopFrameContent(sender: ExtMessageSender): sender is ExtMessageSender & { tab: ExtTab & { id: number } } {
  return sender.id === api.runtime.id && sender.tab !== undefined && typeof sender.tab.id === "number" && sender.frameId === 0 && typeof sender.url === "string";
}

async function onMessage(raw: unknown, sender: ExtMessageSender): Promise<unknown> {
  if (typeof raw !== "object" || raw === null) throw new Refused("bad_message");
  const message = raw as Record<string, unknown>;
  if (typeof message.type !== "string") throw new Refused("bad_message");
  switch (message.type) {
    case "popup:state":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      return popupState(message.tabId as number);
    case "popup:fill":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      await fillLogin(message.tabId as number, message.itemId);
      return {};
    case "popup:card":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      await fillCard(message.tabId as number, message.itemId, message.withCode);
      return {};
    case "popup:address":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      await fillAddress(message.tabId as number, message.itemId, message.addressId);
      return {};
    case "popup:save":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      await saveCaptured(message.tabId as number, message.updateId);
      return {};
    case "popup:dismiss":
      if (!fromPopup(sender)) throw new Refused("bad_sender");
      if (typeof message.tabId === "number" && pending.drop(message.tabId)) clearBadge(message.tabId);
      return {};
    case "rp:lockstate": {
      // The content script learns the state for its banner. A recent confirmation is reused for this; an operation never is.
      if (!fromTopFrameContent(sender)) throw new Refused("bad_sender");
      const state = guard(lockState, "list", now()).allow ? lockState : await confirm();
      return { state: state.kind };
    }
    case "rp:captured": {
      // The origin is the browser's own report of the sender, not a field of the message.
      if (!fromTopFrameContent(sender)) throw new Refused("bad_sender");
      const proposal = proposeOrigin(sender.url as string);
      if (!proposal.ok) throw new Refused(proposal.reason);
      const { password } = message;
      const username = captureUsername(message);
      if (!validCaptureFields(username, password)) throw new Refused("bad_message");
      // Nothing is kept while an agent session is active or the engine cannot say there is none.
      await requireOpen("capture");
      pending.set(sender.tab.id, { origin: proposal.origin, username, password: password as string, at: now() });
      api.action.setBadgeText({ tabId: sender.tab.id, text: "1" }).catch(() => {});
      return {};
    }
    default:
      throw new Refused("bad_message");
  }
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  onMessage(message, sender).then(
    (result) => sendResponse({ ok: true, result }),
    (error: unknown) => sendResponse({ ok: false, code: error instanceof Refused ? error.code : "failed" }),
  );
  return true; // answer asynchronously
});

// A captured password never follows the user to another origin, and never outlives its tab.
api.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  const proposal = proposeOrigin(details.url);
  if (pending.navigated(details.tabId, proposal.ok ? proposal.origin : null)) clearBadge(details.tabId);
});
api.tabs.onRemoved.addListener((tabId) => {
  pending.drop(tabId);
});

// Keep the toolbar and the pages honest while nobody clicks: ask the engine twice a minute, and drop expired captures.
// (An operation never relies on this: it asks for itself.)
api.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES });
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== POLL_ALARM) return;
  for (const tabId of pending.expired(now())) {
    pending.drop(tabId);
    clearBadge(tabId);
  }
  void confirm();
});

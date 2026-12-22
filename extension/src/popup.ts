// Popup: the user's gesture. Shows summaries only (titles, user names, a card's last digits, an address's city). A password,
// a card number and a security code are never sent here. Text is set with textContent, never as HTML. When the background
// reports a lockdown, or cannot confirm there is none, it shows only that and offers nothing to click.
import { refusalText, TEXT, LOCK_TEXT } from "./copy.ts";

export {};

const api: ExtApi = globalThis.browser ?? globalThis.chrome;
const root = document.getElementById("root");

function el(tag: string, text?: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function say(text: string): void {
  root?.replaceChildren(el("p", text));
}

async function send(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  const reply = (await api.runtime.sendMessage(message)) as { ok?: unknown; code?: unknown; result?: unknown } | undefined;
  if (!reply || reply.ok !== true) throw new Error(typeof reply?.code === "string" ? reply.code : "failed");
  return (reply.result ?? {}) as Record<string, unknown>;
}

// A refusal is shown with a way back to the list. The message is the words for the reason code, never the code itself.
function fail(error: unknown, tabId: number): void {
  const code = error instanceof Error ? error.message : "failed";
  const back = el("button", TEXT.back);
  back.addEventListener("click", () => void render(tabId));
  root?.replaceChildren(el("p", refusalText(code)), back);
}

interface Match {
  id: string;
  title: string;
  username: string;
}

interface Choice {
  id: string;
  title: string;
  label: string;
  address: string | null;
}

interface PendingView {
  username: string;
  updateId: string | null;
  updateTitle: string | null;
}

// A button that does one thing. While the background works (a card waits for the owner in the app) the page says so, and a
// success closes the popup. The button is disabled at once so one click sends one request.
function actionButton(title: string, detail: string, tabId: number, onPress: () => Promise<unknown>): HTMLButtonElement {
  const button = el("button") as HTMLButtonElement;
  const row = el("span", undefined, { class: "row" });
  row.append(el("strong", title), el("span", detail, { class: "muted" }));
  button.append(row);
  button.addEventListener("click", async () => {
    button.disabled = true;
    say(TEXT.waiting);
    try {
      await onPress();
      window.close();
    } catch (error) {
      fail(error, tabId);
    }
  });
  return button;
}

function heading(text: string): HTMLElement {
  return el("h2", text);
}

async function render(tabId: number): Promise<void> {
  let state: Record<string, unknown>;
  try {
    state = await send({ type: "popup:state", tabId });
  } catch (error) {
    return fail(error, tabId);
  }
  if (state.lock !== "open") return say(state.lock === "locked" ? LOCK_TEXT.locked : LOCK_TEXT.unconfirmed);
  if (!state.exists) return say(TEXT.noVault);
  if (!state.unlocked) return say(TEXT.appLocked);
  const origin = typeof state.origin === "string" ? state.origin : TEXT.unknownAccount;
  const nodes: HTMLElement[] = [el("h1", origin)];
  const pending = state.pending as PendingView | null;
  if (pending) {
    const box = el("div", undefined, { class: "banner" });
    const update = pending.updateId !== null;
    const who = pending.username || TEXT.thisAccount;
    box.append(
      el("p", update ? `${TEXT.updateLogin} "${pending.updateTitle ?? ""}" for ${who}?` : `${TEXT.saveLogin} ${who}?`),
      el("p", TEXT.notChanged, { class: "muted" }),
    );
    const save = el("button", update ? TEXT.sendUpdate : TEXT.sendNew);
    save.addEventListener("click", async () => {
      try {
        await send({ type: "popup:save", tabId, updateId: pending.updateId });
        say(TEXT.sent);
      } catch (error) {
        fail(error, tabId);
      }
    });
    const dismiss = el("button", TEXT.dismiss);
    dismiss.addEventListener("click", async () => {
      await send({ type: "popup:dismiss", tabId }).catch(() => {});
      void render(tabId);
    });
    box.append(save, dismiss);
    nodes.push(box);
  }

  const matches = (Array.isArray(state.matches) ? state.matches : []) as Match[];
  nodes.push(heading(TEXT.logins));
  if (matches.length === 0) nodes.push(el("p", TEXT.noLogins, { class: "muted" }));
  for (const item of matches) {
    nodes.push(
      actionButton(item.title || origin, item.username, tabId, () => send({ type: "popup:fill", tabId, itemId: item.id })),
    );
  }

  const cards = (Array.isArray(state.cards) ? state.cards : []) as Choice[];
  if (cards.length > 0) nodes.push(heading(TEXT.cards));
  for (const card of cards) {
    nodes.push(
      actionButton(`${TEXT.fillCard}: ${card.title}`, card.label, tabId, () =>
        send({ type: "popup:card", tabId, itemId: card.id, withCode: false }),
      ),
      actionButton(`${TEXT.fillCardWithCode}: ${card.title}`, card.label, tabId, () =>
        send({ type: "popup:card", tabId, itemId: card.id, withCode: true }),
      ),
    );
  }

  const addresses = (Array.isArray(state.addresses) ? state.addresses : []) as Choice[];
  if (addresses.length > 0) nodes.push(heading(TEXT.addresses));
  for (const address of addresses) {
    nodes.push(
      actionButton(`${TEXT.fillAddress}: ${address.title}`, address.label, tabId, () =>
        send({ type: "popup:address", tabId, itemId: address.id, addressId: address.address }),
      ),
    );
  }
  root?.replaceChildren(...nodes);
}

const [tab] = await api.tabs.query({ active: true, currentWindow: true });
if (tab && typeof tab.id === "number") void render(tab.id);
else say(TEXT.noPage);

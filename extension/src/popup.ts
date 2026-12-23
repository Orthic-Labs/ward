// Popup: the user's gesture. Shows summaries only (titles, user names, a card's last digits, an address's city). The state,
// the requests and what each answer means are the core's (startPopup); this file draws each view and words it. Text is set
// with textContent, never as HTML.
import { startPopup, type PopupView } from "@rightkit/vault-extension-core";
import { refusalText, TEXT, LOCK_TEXT } from "./copy.ts";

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

function button(text: string, onPress: () => void): HTMLElement {
  const node = el("button", text);
  node.addEventListener("click", onPress);
  return node;
}

// A button that does one thing. It is disabled at once, so it shows that the press was taken.
function actionButton(title: string, detail: string, onPress: () => void): HTMLButtonElement {
  const node = el("button") as HTMLButtonElement;
  const row = el("span", undefined, { class: "row" });
  row.append(el("strong", title), el("span", detail, { class: "muted" }));
  node.append(row);
  node.addEventListener("click", () => {
    node.disabled = true;
    onPress();
  });
  return node;
}

function draw(view: PopupView): void {
  switch (view.kind) {
    case "locked": return say(LOCK_TEXT.locked);
    case "unconfirmed": return say(LOCK_TEXT.unconfirmed);
    case "noVault": return say(TEXT.noVault);
    case "appLocked": return say(TEXT.appLocked);
    case "noPage": return say(TEXT.noPage);
    case "waiting": return say(TEXT.waiting);
    case "sent": return say(TEXT.sent);
    // A refusal is shown with a way back to the list. The message is the words for the reason code, never the code itself.
    case "refused": return root?.replaceChildren(el("p", refusalText(view.code)), button(TEXT.back, view.back));
  }
  const origin = view.origin ?? TEXT.unknownAccount;
  const nodes: HTMLElement[] = [el("h1", origin)];
  const pending = view.pending;
  if (pending) {
    const box = el("div", undefined, { class: "banner" });
    const who = pending.username || TEXT.thisAccount;
    box.append(
      el("p", pending.update ? `${TEXT.updateLogin} "${pending.updateTitle}" for ${who}?` : `${TEXT.saveLogin} ${who}?`),
      el("p", TEXT.notChanged, { class: "muted" }),
      button(pending.update ? TEXT.sendUpdate : TEXT.sendNew, pending.save),
      button(TEXT.dismiss, pending.dismiss),
    );
    nodes.push(box);
  }

  nodes.push(el("h2", TEXT.logins));
  if (view.logins.length === 0) nodes.push(el("p", TEXT.noLogins, { class: "muted" }));
  for (const login of view.logins) nodes.push(actionButton(login.title || origin, login.username, login.fill));

  if (view.cards.length > 0) nodes.push(el("h2", TEXT.cards));
  for (const card of view.cards) {
    nodes.push(
      actionButton(`${TEXT.fillCard}: ${card.title}`, card.label, () => card.fill(false)),
      actionButton(`${TEXT.fillCardWithCode}: ${card.title}`, card.label, () => card.fill(true)),
    );
  }

  if (view.addresses.length > 0) nodes.push(el("h2", TEXT.addresses));
  for (const address of view.addresses) nodes.push(actionButton(`${TEXT.fillAddress}: ${address.title}`, address.label, address.fill));
  root?.replaceChildren(...nodes);
}

void startPopup(api, { onView: draw, close: () => window.close() });

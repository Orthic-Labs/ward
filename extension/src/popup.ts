// Popup: the user's gesture. A search box over the logins for this page, or over the vault, and one item opened. What is
// asked and what each answer means are the core's (startPopup, createPopupVault); this file draws and words them. Text is
// set with textContent, never as HTML.
import { createPopupVault, extensionApi, startPopup, type PopupItem, type PopupView } from "@rightkit/vault-extension-core";
import { fieldName, refusalText, TEXT, LOCK_TEXT } from "./copy.ts";

const api = extensionApi<ExtApi>();
const vault = createPopupVault(api);
const root = document.getElementById("root");

function el(tag: string, text?: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function box(cls: string, ...nodes: HTMLElement[]): HTMLElement {
  const node = el("div", undefined, { class: cls });
  node.append(...nodes);
  return node;
}

function button(text: string, onPress: () => void, cls = ""): HTMLButtonElement {
  const node = el("button", text, { type: "button", class: cls }) as HTMLButtonElement;
  node.addEventListener("click", onPress);
  return node;
}

// ---- the frame: a search box, the content, and what can be made ------------------------------------------------------

const search = el("input", undefined, { type: "search", placeholder: TEXT.search, "aria-label": TEXT.search }) as HTMLInputElement;
// Not a live region: it would read a shown password aloud. Single messages are (`say`).
const content = el("div", undefined, { class: "content" });
const header = box("header", search, button(TEXT.lock, () => void attempt(async () => {
  await vault.lock();
  location.reload();
})));
const footer = box(
  "footer",
  button(TEXT.newLogin, () => drawCreate()),
  button(TEXT.generate, () => void attempt(async () => showGenerated(await vault.generate()))),
  el("span", TEXT.paired, { class: "muted" }),
);
let pageView: HTMLElement[] = [el("p", TEXT.checking)];
let currentOrigin: string | undefined;
/** The logins that fit this page, by item: an item found by a search fills as well as one from the list. */
let fills = new Map<string, () => void>();
/** The person chose to save, so what comes next is about that. */
let saving: "save" | "update" | undefined;

function show(...nodes: HTMLElement[]): void {
  content.replaceChildren(...nodes);
}

// The vault's controls appear only once there is an unlocked vault to use them on.
function frame(open: boolean): void {
  header.hidden = !open;
  footer.hidden = !open;
}

function say(text: string, ...after: HTMLElement[]): void {
  pageView = [el("p", text, { role: "status" }), ...after];
  show(...pageView);
}

async function attempt(work: () => Promise<void>): Promise<void> {
  // Back leads to what was on screen, with whatever was typed in it.
  const before = [...content.childNodes];
  try {
    await work();
  } catch (error) {
    const code = error instanceof Error ? error.message : "failed";
    content.replaceChildren(el("p", refusalText(code), { role: "alert" }), button(TEXT.back, () => content.replaceChildren(...before)));
  }
}

// Copies through the desktop app so secrets never touch the browser clipboard and clear after 30 s.
function copyAction(action: () => Promise<void>): HTMLButtonElement {
  const node = button(TEXT.copy, () => void attempt(async () => {
    await action();
    node.textContent = TEXT.copied;
  }));
  return node;
}

// ---- the vault ------------------------------------------------------------------------------------------------------

function row(title: string, detail: string, onOpen: () => void, ...actions: HTMLElement[]): HTMLElement {
  const open = button("", onOpen, "open");
  open.append(el("strong", title), el("span", detail, { class: "muted" }));
  return box("row", open, ...actions);
}

/** A row that opens nothing: only its buttons act. */
function plainRow(title: string, detail: string, ...actions: HTMLElement[]): HTMLElement {
  return box("row", box("value", el("strong", title), el("span", detail, { class: "muted" })), ...actions);
}

function field(label: string, value: HTMLElement, ...actions: HTMLElement[]): HTMLElement {
  return box("field", box("value", el("span", label, { class: "muted" }), value), ...actions);
}

const HIDDEN = "••••••••";

function showGenerated(value: string): void {
  const shown = el("p", HIDDEN, { class: "secret" });
  const toggle = button(TEXT.show, () => {
    const hidden = shown.textContent === HIDDEN;
    shown.textContent = hidden ? value : HIDDEN;
    toggle.textContent = hidden ? TEXT.hide : TEXT.show;
  });
  show(
    el("h2", TEXT.generated),
    field("", shown, toggle),
    box("actions", copyAction(() => vault.copyGenerated(value)), button(TEXT.back, () => show(...pageView))),
  );
}

async function openItem(id: string): Promise<void> {
  drawItem(await vault.item(id));
}

function drawItem(item: PopupItem): void {
  const nodes: HTMLElement[] = [el("h1", item.title || TEXT.unknownAccount)];
  if (item.username) nodes.push(field(TEXT.username, el("span", item.username), copyAction(() => vault.copy(item.id, "username"))));
  for (const name of item.secret_fields.filter((one) => !item.hidden_fields.includes(one))) {
    const shown = el("span", HIDDEN, { class: "secret" });
    const reveal = button(TEXT.show, () => void attempt(async () => {
      const hidden = reveal.textContent === TEXT.show;
      shown.textContent = hidden ? await vault.reveal(item.id, name) : HIDDEN;
      reveal.textContent = hidden ? TEXT.hide : TEXT.show;
    }));
    nodes.push(field(fieldName(name), shown, reveal, copyAction(() => vault.copy(item.id, name))));
  }
  if (item.codes.totp) {
    const code = el("span", HIDDEN, { class: "secret" });
    const left = el("span", "", { class: "muted" });
    let timer = 0;
    // A code is shown while it works, then hidden: the next one takes another press.
    const see = button(TEXT.show, () => void attempt(async () => {
      const now = await vault.totp(item.id);
      const ends = Date.now() + now.valid_for_seconds * 1000;
      clearInterval(timer);
      const draw = (): void => {
        const seconds = Math.ceil((ends - Date.now()) / 1000);
        code.textContent = seconds > 0 ? now.code : HIDDEN;
        left.textContent = seconds > 0 ? TEXT.secondsLeft(seconds) : "";
        if (seconds <= 0 || !code.isConnected) clearInterval(timer);
      };
      draw();
      timer = window.setInterval(draw, 1000);
    }));
    nodes.push(field(TEXT.oneTimeCode, code, left, see, copyAction(async () => vault.copyGenerated((await vault.totp(item.id)).code))));
  }
  const site = item.origins[0];
  if (site) nodes.push(field(TEXT.website, el("span", site)));
  const fill = fills.get(item.id);
  nodes.push(box(
    "actions",
    ...(fill ? [button(TEXT.fill, fill, "primary")] : []),
    button(TEXT.edit, () => drawEdit(item), fill ? "" : "primary"),
    button(TEXT.back, () => show(...pageView)),
  ));
  show(...nodes);
}

function drawCreate(): void {
  const input = (label: string, value: string, type = "text"): [HTMLElement, HTMLInputElement] => {
    const node = el("input", undefined, { type, autocomplete: "off" }) as HTMLInputElement;
    node.value = value;
    const wrap = el("label", label, { class: "edit" });
    wrap.append(node);
    return [wrap, node];
  };
  const host = currentOrigin ? new URL(currentOrigin).host : "";
  const [titleRow, title] = input(TEXT.title, host);
  const [userRow, username] = input(TEXT.username, "");
  const [passwordRow, password] = input(TEXT.password, "", "password");
  const [siteRow, website] = input(TEXT.website, currentOrigin ?? "");
  const save = button(TEXT.save, () => void attempt(async () => {
    const origins = website.value.trim() ? [website.value.trim()] : [];
    const created = await vault.create({
      title: title.value.trim() || host || TEXT.unknownAccount,
      username: username.value,
      ...(origins.length ? { origins } : {}),
      ...(password.value ? { password: password.value } : {}),
    }) as { id?: string };
    if (created?.id) await openItem(created.id);
    else show(...pageView);
  }), "primary");
  const gen = button(TEXT.generate, () => void attempt(async () => {
    password.value = await vault.generate();
  }));
  show(el("h2", TEXT.newLogin), titleRow, userRow, passwordRow, siteRow, box("actions", save, gen, button(TEXT.back, () => show(...pageView))));
}

function drawEdit(item: PopupItem): void {
  const input = (label: string, value: string, type = "text"): [HTMLElement, HTMLInputElement] => {
    const node = el("input", undefined, { type, autocomplete: "off" }) as HTMLInputElement;
    node.value = value;
    const wrap = el("label", label, { class: "edit" });
    wrap.append(node);
    return [wrap, node];
  };
  const [titleRow, title] = input(TEXT.title, item.title);
  const [userRow, username] = input(TEXT.username, item.username);
  const [passwordRow, password] = input(TEXT.newPassword, "", "password");
  const save = button(TEXT.save, () => void attempt(async () => {
    drawItem(await vault.save(item.id, item.revision, {
      title: title.value,
      username: username.value,
      // Left empty, the saved password stays as it is.
      ...(password.value ? { set_secrets: { password: password.value } } : {}),
    }));
  }), "primary");
  show(titleRow, userRow, passwordRow, box("actions", save, button(TEXT.back, () => drawItem(item))));
}

// Each keystroke asks again; only the answer to the latest text is drawn.
let asked = 0;
search.addEventListener("input", () => {
  const text = search.value.trim();
  const turn = ++asked;
  if (!text) return show(...pageView);
  void attempt(async () => {
    const items = await vault.search(text);
    if (turn !== asked) return;
    if (items.length === 0) return show(el("p", TEXT.noResults, { class: "muted" }));
    show(...items.map((item) => row(
      item.title || TEXT.unknownAccount,
      item.username,
      () => void attempt(() => openItem(item.id)),
      ...(item.username ? [copyAction(() => vault.copy(item.id, "username"))] : []),
    )));
  });
});

// ---- the page -------------------------------------------------------------------------------------------------------

// The master password is typed in the app's window, never here. The code says which browser the window asks for.
async function askApp(): Promise<void> {
  const answer = await vault.unlockInApp();
  switch (answer.state) {
    case "open": return location.reload();
    case "refused": return say(TEXT.unlockRefused, button(TEXT.tryAgain, () => void attempt(askApp), "primary"));
    case "waiting":
      say(TEXT.unlockWaiting, el("p", answer.code, { class: "code" }));
      setTimeout(() => void attempt(askApp), 1500);
  }
}

function drawWaiting(): void {
  const code = el("p", "", { class: "code" });
  say(TEXT.waiting, code);
  void vault.code().then((digits) => { code.textContent = digits; }, () => code.remove());
}

// Off until the person turns it on. The app keeps the setting.
function keepUnlocked(): HTMLElement {
  const tick = el("input", undefined, { type: "checkbox" }) as HTMLInputElement;
  const wrap = el("label", undefined, { class: "keep" });
  wrap.append(tick, el("span", TEXT.keepUnlocked));
  wrap.title = TEXT.keepUnlockedNote;
  tick.disabled = true;
  void vault.keepUnlocked().then((on) => { tick.checked = on; tick.disabled = false; }, () => wrap.remove());
  tick.addEventListener("change", () => void attempt(async () => { tick.checked = await vault.setKeepUnlocked(tick.checked); }));
  return wrap;
}

/** After something was put right in the app: the pop-up starts over. */
const checkAgain = (): HTMLButtonElement => button(TEXT.tryAgain, () => location.reload(), "primary");

function draw(view: PopupView): void {
  frame(view.kind === "ready" || view.kind === "waiting" || view.kind === "refused");
  switch (view.kind) {
    case "locked": return say(LOCK_TEXT.locked);
    case "unconfirmed": return say(LOCK_TEXT.unconfirmed, checkAgain());
    case "unpaired": return say(TEXT.pair, el("p", view.code, { class: "code" }), button(TEXT.pairDone, view.retry, "primary"));
    case "noVault": return say(TEXT.noVault, checkAgain());
    case "appLocked": return say(TEXT.appLocked,
      button(TEXT.unlockWithApp, () => void attempt(askApp), "primary"),
      // Only where the app has it set up.
      ...(view.deviceUnlock === false ? [] : [button(TEXT.unlockWithDevice, () => void attempt(async () => {
        await vault.unlock();
        location.reload();
      }))]));
    case "noPage": return say(TEXT.noPage);
    case "waiting": return drawWaiting();
    // It follows only what Ward has done.
    case "sent": return say(saving === "update" ? TEXT.updated : saving ? TEXT.saved : TEXT.fillOnly);
    // A refusal is shown with a way back to the list. The message is the words for the reason code, never the code itself.
    case "refused": return say(refusalText(view.code), view.code === "host_unavailable" ? checkAgain() : button(TEXT.back, view.back));
  }
  currentOrigin = view.origin ?? undefined;
  const site = view.origin ? new URL(view.origin).host : TEXT.unknownAccount;
  const nodes: HTMLElement[] = [];
  const offered = view.pending;
  if (offered) {
    const choices = offered.choices ?? [];
    const save = (kind: typeof saving, go: () => void) => () => { saving = kind; go(); };
    nodes.push(choices.length > 0 ? box(
      "offer",
      el("strong", TEXT.whichLogin),
      el("span", [site, offered.username].filter(Boolean).join(" · "), { class: "muted" }),
      ...choices.map((one) => plainRow(one.title || site, one.username || TEXT.noName, button(TEXT.update, save("update", one.save)))),
      box(
        "actions",
        ...(offered.never ? [button(TEXT.never, offered.never, "link")] : []),
        button(TEXT.notNow, offered.dismiss),
        button(TEXT.saveNew, save("save", offered.save)),
      ),
    ) : box(
      "offer",
      el("strong", offered.update ? TEXT.updateLogin(offered.updateTitle || site) : TEXT.saveLogin),
      el("span", [site, offered.username].filter(Boolean).join(" · "), { class: "muted" }),
      box(
        "actions",
        ...(offered.never ? [button(TEXT.never, offered.never, "link")] : []),
        button(TEXT.notNow, offered.dismiss),
        button(offered.update ? TEXT.update : TEXT.save, save(offered.update ? "update" : "save", offered.save), "primary"),
      ),
    ));
  }
  nodes.push(el("h2", TEXT.forSite(site)));
  fills = new Map(view.logins.map((login) => [login.id, login.fill]));
  let first: HTMLButtonElement | undefined;
  if (view.logins.length === 0) nodes.push(el("p", TEXT.noLogins, { class: "muted" }));
  for (const [index, login] of view.logins.entries()) {
    const fill = button(TEXT.fill, () => {
      fill.disabled = true;
      login.fill();
    }, index === 0 ? "primary" : "");
    first ??= fill;
    nodes.push(row(login.title || site, login.username, () => void attempt(() => openItem(login.id)), fill));
  }

  if (view.cards.length > 0) nodes.push(el("h2", TEXT.cards));
  for (const card of view.cards) {
    nodes.push(plainRow(card.title, card.label, button(TEXT.fill, () => card.fill(false)),
      button(TEXT.withCode, () => card.fill(true))));
  }

  if (view.addresses.length > 0) nodes.push(el("h2", TEXT.addresses));
  for (const address of view.addresses) {
    nodes.push(plainRow(address.title, address.label, button(TEXT.fill, address.fill)));
  }
  const recentSlot = box("recent");
  nodes.push(recentSlot);
  nodes.push(keepUnlocked());
  pageView = nodes;
  if (!search.value.trim()) {
    show(...pageView);
    // The shortcut opens the popup; Enter then fills, where there is only one login it can mean.
    if (view.logins.length === 1) first?.focus();
    else search.focus();
  }
  void vault.recent().then((reply) => {
    const items = (reply as { items?: PopupItem[] } | null)?.items ?? [];
    if (items.length === 0) return;
    recentSlot.replaceChildren(
      el("h2", TEXT.recent),
      ...items.map((item) => row(
        item.title || TEXT.unknownAccount,
        item.username,
        () => void attempt(() => openItem(item.id)),
        ...(item.username ? [copyAction(() => vault.copy(item.id, "username"))] : []),
      )),
    );
  }).catch(() => {});
}

frame(false);
show(...pageView);
root?.replaceChildren(header, content, footer);
void startPopup(api, { onView: draw, close: () => window.close() });

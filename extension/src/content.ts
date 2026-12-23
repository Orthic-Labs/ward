// Content script: top frame only (manifest all_frames false, and re-checked here), isolated world only (no `world` key in
// the manifest). It never touches native messaging or the vault. It does five things: report a submitted login to the
// background; read the page's form fields and report them as plain descriptions; write values the background has planned
// (the core decided them) after checking the place is still the same; fill a login when the background says so; and show
// the lockdown banner. It has no imports on purpose: it is a classic script, built as one file.
(() => {
  "use strict";
  if (window.top !== window || location.protocol !== "https:") return;
  const api: ExtApi = globalThis.browser ?? globalThis.chrome;

  // What the background last said: "open", "locked" or "unconfirmed". Until it says "open" nothing is captured; a
  // confirmed "locked" also refuses a fill. The background decides every operation again on its own: this copy only
  // keeps the page side from reading a password it would only be told to throw away.
  let lock: string = "unconfirmed";

  const inputValueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  const formActionGetter = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, "action")?.get;
  if (!inputValueSetter || !formActionGetter) return;

  // Where the form would send its fields. The page's facts go to the core, which decides: a submit button may name a
  // target of its own (`formaction`), and one on another origin is reported in place of the form's, so the core refuses it.
  const submitTarget = (form: HTMLFormElement): string => {
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input")).map((el) => ({
      inForm: el.form === form,
      type: el.type,
      formAction: el.hasAttribute("formaction") ? el.formAction : null,
    }));
    return pageRules.submitTargetOf(String(formActionGetter.call(form)), buttons);
  };

  const MAX_FIELDS = 300;
  const MAX_VALUE_CHARS = 1024;
  const SKIPPED_INPUT_TYPES = ["hidden", "submit", "button", "reset", "image", "file", "checkbox", "radio"];

  // ---- the lock banner ------------------------------------------------------------------------------------------

  // A closed shadow root, styled through the style object only (a page's content security policy can block a style
  // element or attribute). It is a notice for the person, not a boundary: the page can remove it, and the refusal does
  // not depend on it.
  let bannerHost: HTMLElement | null = null;

  function showBanner(show: boolean): void {
    if (!show) {
      bannerHost?.remove();
      bannerHost = null;
      return;
    }
    if (bannerHost?.isConnected) return;
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "closed" });
    const bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.textContent = "RightPass is locked while an agent is using the browser. No logins are filled or saved.";
    const s = bar.style;
    s.setProperty("all", "initial");
    s.setProperty("position", "fixed");
    s.setProperty("top", "0");
    s.setProperty("left", "0");
    s.setProperty("right", "0");
    s.setProperty("z-index", "2147483647");
    s.setProperty("padding", "6px 12px");
    s.setProperty("font", "13px system-ui, sans-serif");
    s.setProperty("color", "#fff");
    s.setProperty("background", "#7a1f1f");
    s.setProperty("text-align", "center");
    shadow.append(bar);
    (document.documentElement ?? document).append(host);
    bannerHost = host;
  }

  function setLock(state: string): void {
    lock = state === "open" || state === "locked" ? state : "unconfirmed";
    showBanner(lock === "locked");
  }

  // ---- what is visible and writable -----------------------------------------------------------------------------

  // What is topmost at the centre of a field, named as the core's HitKind. The browser reports the facts; the core
  // decides whether a person sees the field. The size of a fill target is the core's rule (MIN_FILL_SIDE, reported as the
  // box), not this file's. Hidden fields are never read as usable and never written.
  function hitAtCentre(el: HTMLInputElement): "self" | "inside" | "label" | "other" | "none" {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (hit === null) return "none";
    if (hit === el) return "self";
    if (el.contains(hit)) return "inside";
    if (hit.closest("label")?.control === el) return "label";
    return "other";
  }

  function shown(el: HTMLInputElement): boolean {
    const style = getComputedStyle(el);
    return pageRules.visibleToPerson({
      inputType: el.type,
      ariaHidden: el.getAttribute("aria-hidden") === "true",
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
      hit: hitAtCentre(el),
    });
  }

  function usable(el: HTMLInputElement): boolean {
    if (el.disabled || el.readOnly) return false;
    return shown(el);
  }

  // ---- login fill -----------------------------------------------------------------------------------------------

  function setValue(el: HTMLInputElement, value: string): void {
    inputValueSetter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // The background chose the form, the password field and the user name field from its latest description of this
  // document, with the core's guard (cross-origin submit, fill targets, size). This copy confirms only that the same
  // handles still name the same place; it decides no policy of its own.
  function fill(message: Record<string, unknown>): { ok: boolean; reason?: string } {
    if (lock === "locked") return { ok: false, reason: "locked" };
    if (window.top !== window) return { ok: false, reason: "not_top_frame" };
    // The frame-change defence, last line: the document being filled is still the origin the background checked.
    if (location.origin !== message.origin) return { ok: false, reason: "navigated" };
    if (document.visibilityState !== "visible") return { ok: false, reason: "not_visible" };
    if (
      typeof message.formId !== "string" ||
      typeof message.passwordKey !== "string" ||
      typeof message.username !== "string" ||
      typeof message.password !== "string"
    ) {
      return { ok: false, reason: "bad_message" };
    }
    const password = fieldByKey.get(message.passwordKey);
    if (!password || formOfKey.get(message.passwordKey) !== message.formId) return { ok: false, reason: "stale_field" };
    if (password.type.toLowerCase() !== "password" || !usable(password)) return { ok: false, reason: "field_not_usable" };
    const form = password.form;
    if (form !== null && (!form.isConnected || submitTarget(form) !== formActionSeen.get(message.formId))) {
      return { ok: false, reason: "form_changed" };
    }
    // The user name field is the core's choice: in this form, or for a password in no form, anywhere on the page. A null
    // key, or one that is not a usable field described for this document, writes no name.
    const userKey = typeof message.usernameKey === "string" ? message.usernameKey : null;
    const userField = userKey === null ? undefined : fieldByKey.get(userKey);
    if (userField && usable(userField) && message.username) {
      setValue(userField, message.username);
    }
    setValue(password, message.password);
    return { ok: true };
  }

  // ---- the page's fields, described for the background -----------------------------------------------------------

  // Each field and each form gets a handle that lasts for one description. A write names only handles from the latest
  // description of this same document; the background plans from that description and the core decides every value.
  let counter = 0;
  const handles = new WeakMap<HTMLInputElement, string>();
  let fieldByKey = new Map<string, HTMLInputElement>();
  let formOfKey = new Map<string, string>();
  let formById = new Map<string, HTMLFormElement | null>();
  let formActionSeen = new Map<string, string | null>();

  function handleOf(el: HTMLInputElement): string {
    let key = handles.get(el);
    if (key === undefined) {
      counter += 1;
      key = `field${counter}`;
      handles.set(el, key);
    }
    return key;
  }

  interface FieldReport {
    key: string;
    type: string;
    autocomplete: string;
    name: string;
    id: string;
    visible: boolean;
    enabled: boolean;
    box: { x: number; y: number; width: number; height: number };
    inOpenShadowRoot: boolean;
  }

  interface FormReport {
    formId: string;
    formAction: string | null;
    fields: FieldReport[];
  }

  // One control as the core reads it: what the browser reports, no judgement of its own.
  function fieldReport(el: HTMLInputElement): FieldReport {
    const r = el.getBoundingClientRect();
    return {
      key: handleOf(el),
      type: el.type,
      autocomplete: el.getAttribute("autocomplete") ?? "",
      name: el.name,
      id: el.id,
      visible: shown(el),
      enabled: !el.disabled && !el.readOnly,
      box: { x: r.left, y: r.top, width: r.width, height: r.height },
      inOpenShadowRoot: false,
    };
  }

  function describe(): { viewport: { width: number; height: number }; forms: FormReport[]; documentOrder: string[] } {
    fieldByKey = new Map();
    formOfKey = new Map();
    formById = new Map();
    formActionSeen = new Map();
    const formIds = new Map<HTMLFormElement, string>();
    Array.from(document.forms).forEach((form, index) => {
      const formId = `form${index}`;
      formIds.set(form, formId);
      formById.set(formId, form);
      formActionSeen.set(formId, submitTarget(form));
    });
    formById.set("document", null);
    formActionSeen.set("document", null);
    const groups = new Map<string, FormReport>();
    const order: string[] = [];
    const inputs = Array.from(document.querySelectorAll("input")).filter((el) => !SKIPPED_INPUT_TYPES.includes(el.type));
    for (const el of inputs.slice(0, MAX_FIELDS)) {
      // "document" is the formId of the fields in no form (the core's FORMLESS_FORM_ID).
      const formId = (el.form ? formIds.get(el.form) : undefined) ?? "document";
      const field = fieldReport(el);
      fieldByKey.set(field.key, el);
      formOfKey.set(field.key, formId);
      order.push(field.key);
      let group = groups.get(formId);
      if (!group) {
        group = { formId, formAction: formActionSeen.get(formId) ?? null, fields: [] };
        groups.set(formId, group);
      }
      group.fields.push(field);
    }
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      forms: Array.from(groups.values()),
      documentOrder: order,
    };
  }

  // ---- the values the background planned ------------------------------------------------------------------------

  // Refuses the whole write when any step is not still a usable field of that form: nothing is half filled.
  function write(message: Record<string, unknown>): { ok: boolean; reason?: string } {
    if (lock === "locked") return { ok: false, reason: "locked" };
    if (location.origin !== message.origin) return { ok: false, reason: "navigated" };
    if (document.visibilityState !== "visible") return { ok: false, reason: "not_visible" };
    if (typeof message.formId !== "string" || !Array.isArray(message.steps) || message.steps.length === 0) {
      return { ok: false, reason: "bad_message" };
    }
    if (message.steps.length > MAX_FIELDS) return { ok: false, reason: "bad_message" };
    const formId = message.formId;
    const form = formById.get(formId);
    if (form === undefined) return { ok: false, reason: "stale_form" };
    if (form !== null && (!form.isConnected || submitTarget(form) !== formActionSeen.get(formId))) {
      return { ok: false, reason: "form_changed" };
    }
    const planned: Array<[HTMLInputElement, string]> = [];
    for (const step of message.steps as unknown[]) {
      if (typeof step !== "object" || step === null) return { ok: false, reason: "bad_message" };
      const { fieldKey, value } = step as Record<string, unknown>;
      if (typeof fieldKey !== "string" || typeof value !== "string" || value.length > MAX_VALUE_CHARS) {
        return { ok: false, reason: "bad_message" };
      }
      const el = fieldByKey.get(fieldKey);
      if (!el || formOfKey.get(fieldKey) !== formId) return { ok: false, reason: "stale_field" };
      if (!usable(el)) return { ok: false, reason: "field_not_usable" };
      planned.push([el, value]);
    }
    for (const [el, value] of planned) setValue(el, value);
    return { ok: true };
  }

  api.runtime.onMessage.addListener((raw, sender, sendResponse) => {
    // Only this extension's background, never a page (a page cannot reach this listener) and never another extension.
    if (sender.id !== api.runtime.id || sender.tab || typeof raw !== "object" || raw === null) return undefined;
    const message = raw as Record<string, unknown>;
    if (message.type === "rp:lock") {
      setLock(typeof message.state === "string" ? message.state : "unconfirmed");
      return undefined;
    }
    if (message.type === "rp:describe") {
      sendResponse(lock === "locked" ? { ok: false, reason: "locked" } : { ok: true, result: describe() });
      return undefined;
    }
    if (message.type === "rp:write") {
      sendResponse(write(message));
      return undefined;
    }
    if (message.type !== "rp:fill") return undefined;
    if (typeof message.origin !== "string" || typeof message.password !== "string" || typeof message.username !== "string") {
      sendResponse({ ok: false, reason: "bad_message" });
      return undefined;
    }
    sendResponse(fill(message));
    return undefined;
  });

  // ---- capture --------------------------------------------------------------------------------------------------

  // Report a submitted login. Only real user submissions count: a page cannot forge a trusted event. Nothing is read
  // unless the background has said "open"; the background asks the engine again before it keeps anything.
  document.addEventListener(
    "submit",
    (event) => {
      if (lock !== "open" || !event.isTrusted || !(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      const passwords = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="password"]')).filter((el) => el.value && usable(el));
      const values = passwords.map((el) => el.value);
      // The core decides whether these are a capture: one password (sign in), or two equal ones (sign up with confirmation).
      const captured = pageRules.capturedPassword(values);
      const first = passwords[0];
      if (captured === null || first === undefined) return;
      // The submitted form as the core reads it. The background chooses the user name from this description and keeps only
      // the one text value the core names; the other typed values are dropped with the message.
      const scoped = Array.from(form.querySelectorAll("input")).filter((el) => !SKIPPED_INPUT_TYPES.includes(el.type)).slice(0, MAX_FIELDS);
      const texts: Record<string, string> = {};
      for (const el of scoped) {
        if ((el.type === "text" || el.type === "email" || el.type === "tel") && el.value.length <= MAX_VALUE_CHARS) texts[handleOf(el)] = el.value;
      }
      api.runtime
        .sendMessage({
          type: "rp:captured",
          password: captured,
          passwordKey: handleOf(first),
          viewport: { width: window.innerWidth, height: window.innerHeight },
          fields: scoped.map((el) => fieldReport(el)),
          documentOrder: scoped.map((el) => handleOf(el)),
          values: texts,
        })
        .catch(() => {});
    },
    true,
  );

  // Learn the state for the banner and for capture. The background asks the engine if it has no recent answer.
  api.runtime.sendMessage({ type: "rp:lockstate" }).then(
    (reply) => {
      const r = reply as { ok?: unknown; result?: { state?: unknown } } | undefined;
      setLock(r && r.ok === true && typeof r.result?.state === "string" ? r.result.state : "unconfirmed");
    },
    () => setLock("unconfirmed"),
  );
})();

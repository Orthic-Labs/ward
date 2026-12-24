// Background worker: the only part of the extension that talks to the native host.
//
// The controller is @rightkit/vault-extension-core's startBackground: it holds the host port, applies the lockdown, checks
// where a fill may go, and runs every fill, capture and save. This file gives it the browser and this app's names, and the
// words for the fields a card or address fill writes. The limits are the core's `BACKGROUND_DEFAULTS`.
import { startBackground } from "@rightkit/vault-extension-core";
import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";

const api: ExtApi = globalThis.browser ?? globalThis.chrome;

startBackground(api, {
  hostName: "com.rightpass.vault",
  popupPage: "popup.html",
  pollAlarm: "rp-lock-poll",
  badge: { locked: "LOCK", unconfirmed: "!", pending: "1" },
  cardLabels: CARD_LABELS,
  addressLabels: ADDRESS_LABELS,
});

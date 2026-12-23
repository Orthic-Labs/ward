// Background worker: the only part of the extension that talks to the native host.
//
// The controller is @rightkit/vault-extension-core's startBackground: it holds the host port, applies the lockdown, checks
// where a fill may go, and runs every fill, capture and save. This file gives it the browser, this app's names and limits,
// and the words for the fields a card or address fill writes.
import { startBackground } from "@rightkit/vault-extension-core";
import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";

const api: ExtApi = globalThis.browser ?? globalThis.chrome;

startBackground(api, {
  hostName: "com.rightpass.vault",
  popupPage: "popup.html",
  requestTimeoutMs: 15000,
  pollAlarm: "rp-lock-poll",
  pollMinutes: 0.5,
  maxMatches: 50,
  maxChoices: 50,
  maxItemIdChars: 128,
  badge: { locked: "LOCK", unconfirmed: "!", pending: "1" },
  cardLabels: CARD_LABELS,
  addressLabels: ADDRESS_LABELS,
});

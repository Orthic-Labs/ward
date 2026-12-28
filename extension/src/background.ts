// Background worker: the only part of the extension that talks to the native host.
//
// The controller is @rightkit/vault-extension-core's startBackground: it holds the host port, applies the lockdown, checks
// where a fill may go, and runs only user-selected fills in this app. This file gives it the browser, names, and the
// words for the fields a card or address fill writes. The limits are the core's `BACKGROUND_DEFAULTS`.
import { extensionApi, startBackground } from "@rightkit/vault-extension-core";
import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";

const api = extensionApi<ExtApi>();

startBackground(api, {
  hostName: "com.orthiclabs.ward.vault",
  popupPage: "popup.html",
  gesturePageScript: "content.js",
  cardLabels: CARD_LABELS,
  addressLabels: ADDRESS_LABELS,
});

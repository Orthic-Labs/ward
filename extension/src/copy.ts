// Every word the extension shows. Plain words, no hype. The core rules give a reason code; this file says it to the person.
import type { AddressLabels, CardLabels } from "@rightkit/vault-extension-core";

export const CARD_LABELS: CardLabels = {
  holder: "Name on card",
  number: "Card number",
  expiry: "Expiry date",
  "expiry-month": "Expiry month",
  "expiry-year": "Expiry year",
  cvc: "Security code",
};

export const ADDRESS_LABELS: AddressLabels = {
  fullName: "Full name",
  givenName: "First name",
  familyName: "Last name",
  organization: "Organization",
  line1: "Address line 1",
  line2: "Address line 2",
  city: "City",
  region: "State or region",
  postalCode: "Postal code",
  country: "Country",
  email: "Email",
  phone: "Phone",
};

export const TEXT = {
  noPage: "No page to fill.",
  noVault: "No vault yet. Create one in the RightPass app.",
  appLocked: "RightPass is locked. Unlock it in the app.",
  noLogins: "No saved login for this site.",
  logins: "Logins",
  cards: "Cards",
  addresses: "Addresses",
  fillCard: "Fill card",
  fillCardWithCode: "Fill card with security code",
  fillAddress: "Fill address",
  waiting: "Approve this in the RightPass app. Waiting for your answer.",
  sent: "Sent. Confirm it in the RightPass app.",
  saveLogin: "Save the login for",
  updateLogin: "Update the saved login",
  notChanged: "You confirm it in the RightPass app. Nothing is changed before that.",
  sendNew: "Send to RightPass",
  sendUpdate: "Send update to RightPass",
  dismiss: "Dismiss",
  back: "Back",
  thisAccount: "this account",
  failed: "RightPass could not do that.",
  unknownAccount: "RightPass",
};

export const LOCK_TEXT = {
  locked: "RightPass is locked while an agent is using the browser. Nothing is filled or saved.",
  unconfirmed: "RightPass cannot confirm that no agent is using the browser. Nothing is filled or saved.",
};

// Reason codes from the background and the core, as the person reads them.
const REFUSALS: Record<string, string> = {
  host_unavailable: "RightPass is not running, or the browser link is not set up.",
  locked: LOCK_TEXT.locked,
  unconfirmed: LOCK_TEXT.unconfirmed,
  unknown_method: "The RightPass browser link is out of date. Update RightPass.",
  insecure_page: "RightPass fills only on https pages.",
  navigated: "The page changed. Try again.",
  focus_changed: "Focus changed. Try again.",
  page_loading: "The page is still loading. Try again.",
  no_login_form: "This page has no sign-in form with a password field. Not filled.",
  ambiguous_fields: "More than one password field. Fill it by hand.",
  no_fields: "This form has no fields RightPass can fill. Not filled.",
  mixed_roots: "This form's fields are split between the page and a hidden part of it. Not filled.",
  binding_not_verified: "The form is not the page you are on. Try again.",
  bad_origin: "This page address could not be checked. Not filled.",
  bad_binding: "This form could not be checked. Not filled.",
  form_action_cross_origin: "This form sends your password to another site. Not filled.",
  submit_cross_origin: "This form sends your details to another site. Not filled.",
  submit_refused: "This form sends your details somewhere RightPass will not fill. Not filled.",
  submit_not_https: "This form sends your details without https. Not filled.",
  cross_origin_frame: "This page is not served from one site. Not filled.",
  no_match: "That item is not for this site.",
  frame_refused: "Only the top page is filled.",
  not_card_form: "This page has no card form.",
  not_address_form: "This page has no address form.",
  nothing_to_fill: "Nothing on this page takes these details.",
  binding_changed: "The form changed before it could be filled. Try again.",
  describe_failed: "This page could not be read. Try again.",
  stale_field: "The form changed before it could be filled. Try again.",
  field_not_usable: "A field on this page is hidden or read-only now. Nothing is filled.",
  form_changed: "The form changed before it could be filled. Try again.",
  bad_selection: "The chosen details could not be used on this page.",
  no_secret: "This item has nothing to fill.",
  approval_timeout: "Nobody approved it in RightPass in time. Try again.",
  denied: "You refused this in RightPass. Nothing is filled.",
  no_vault: "No vault yet. Create one in the RightPass app.",
  engine_unavailable: "RightPass could not reach the vault. Try again.",
};

export function refusalText(code: string): string {
  return REFUSALS[code] ?? TEXT.failed;
}

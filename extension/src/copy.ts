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
  pair: "Connect this browser to Ward. In the Ward app, open Browser extension and approve the request with this code:",
  pairDone: "I approved it",
  noVault: "No vault yet. Create one in the Ward app.",
  appLocked: "Ward is locked. Unlock it in the app.",
  noLogins: "No saved login for this site.",
  logins: "Logins",
  cards: "Cards",
  addresses: "Addresses",
  fillCard: "Fill card",
  fillCardWithCode: "Fill card with security code",
  fillAddress: "Fill address",
  waiting: "Checking the page and Ward. If the app asks for approval, confirm there.",
  fillOnly: "Fills only when you choose an item here. Save or update items in the Ward app.",
  back: "Back",
  failed: "Ward could not do that.",
  unknownAccount: "Ward",
};

export const LOCK_TEXT = {
  locked: "An agent is using this browser. Ward won’t fill anything while it’s active.",
  unconfirmed: "Ward couldn’t confirm the browser is ready to fill. Check the browser link or open Ward and try again.",
};

// Reason codes from the background and the core, as the person reads them.
const REFUSALS: Record<string, string> = {
  host_unavailable: "Ward is not running, or the browser link is not set up.",
  locked: LOCK_TEXT.locked,
  unconfirmed: LOCK_TEXT.unconfirmed,
  unknown_method: "The Ward browser link is out of date. Update Ward.",
  insecure_page: "Ward fills only on https pages.",
  navigated: "The page changed. Try again.",
  focus_changed: "Focus changed. Try again.",
  page_loading: "The page is still loading. Try again.",
  no_login_form: "This page has no sign-in form with a password field. Not filled.",
  ambiguous_fields: "More than one password field. Fill it by hand.",
  no_fields: "This form has no fields Ward can fill. Not filled.",
  mixed_roots: "This form's fields are split between the page and a hidden part of it. Not filled.",
  binding_not_verified: "The form is not the page you are on. Try again.",
  bad_origin: "This page address could not be checked. Not filled.",
  bad_binding: "This form could not be checked. Not filled.",
  form_action_cross_origin: "This form sends your password to another site. Not filled.",
  submit_cross_origin: "This form sends your details to another site. Not filled.",
  submit_refused: "This form sends your details somewhere Ward will not fill. Not filled.",
  submit_not_https: "This form sends your details without https. Not filled.",
  cross_origin_frame: "This page is not served from one site. Not filled.",
  no_match: "That item is not for this site.",
  unpaired: "This browser is not connected to Ward. Open this pop-up again to connect it.",
  no_gesture: "That click took too long. Try again.",
  signature_required: "The Ward browser link is out of date. Update the extension.",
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
  approval_timeout: "Nobody approved it in Ward in time. Try again.",
  denied: "You refused this in Ward. Nothing is filled.",
  no_vault: "No vault yet. Create one in the Ward app.",
  engine_unavailable: "Ward could not reach the vault. Try again.",
  engine_refused: "Ward refused this browser request. Check browser access in Ward.",
  engine_identity: "Ward could not verify the local vault engine. Open Ward and try again.",
  origin_refused: "Ward will not fill on this page address.",
  ip_literal: "Ward does not fill on IP addresses.",
};

export function refusalText(code: string): string {
  return REFUSALS[code] ?? TEXT.failed;
}

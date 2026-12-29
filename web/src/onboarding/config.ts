// Which onboarding screens this build offers, and the addresses they link to. Each flag turns on a screen whose logic
// comes from @rightkit/vault-web; it stays false until the release that carries that logic is adopted here. A screen
// behind a false flag is not reachable: nobody is shown a step this build cannot carry out.

/** Setting up the sync service in the person's own Cloudflare account from this page (sign-in or a pasted token). */
export const CLOUDFLARE_SETUP_WIRED = true;

/**
 * Cloudflare OAuth sign-in button ("Connect Cloudflare"). Stays false while the OAuth app is private so
 * visitors see only the API token setup path instead of hitting a private-app OAuth refusal. Flipped to
 * true only after explicit approval to promote the Cloudflare OAuth client to public.
 */
export const CLOUDFLARE_OAUTH_PUBLIC = false;

/** Signing in on a new browser with the setup code or the sign-in address and Secret Key from the Emergency Kit. */
export const SETUP_CODE_SIGN_IN_WIRED = false;

/** Reading another password manager's export file in this browser. */
export const WEB_IMPORT_WIRED = false;

/** Store pages, added once each listing exists. An empty address hides its button. */
export const LINKS = {
  source: "https://github.com/Orthic-Labs/ward",
  releases: "",
  security: "https://github.com/Orthic-Labs/ward/blob/main/SECURITY.md",
  cloudflareSignUp: "https://dash.cloudflare.com/sign-up",
  appStore: "",
  chromeExtension: "",
} as const;

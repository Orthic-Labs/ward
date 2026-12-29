// The addresses and identifiers the onboarding screens are built with. No rule lives here.

// Public PKCE OAuth client ID for Ward. Making the client public is Adrian's to trigger.
export const CLOUDFLARE_CLIENT_ID =
  (import.meta.env["VITE_CF_OAUTH_CLIENT_ID"] as string | undefined) || "3263a35d60a3f79480a79b8ad79e90bf";

/** Where Cloudflare sends the tab back to. */
export const redirectUri = (origin: string): string => `${origin}/start`;

/** Store pages, added once each listing exists. An empty address hides its button. */
export const LINKS = {
  source: "https://github.com/Orthic-Labs/ward",
  releases: "",
  security: "https://github.com/Orthic-Labs/ward/blob/main/SECURITY.md",
  appStore: "",
  chromeExtension: "",
} as const;

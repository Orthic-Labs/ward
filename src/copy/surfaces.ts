// Wording for the app's own lock and the extension's: what stays open, and what a locked extension asks for.
export const surfacesCopy = {
  methods: { touch_id: "Touch ID", mac_password: "your Mac password", hello: "Windows Hello" } as Record<string, string>,
  browsers: { chromium: "your browser", firefox: "Firefox" } as Record<string, string>,
  keepTitle: "Keep unlocked",
  keepBody: "The app locks after 30 minutes without use, the extension when you close the browser, and both when this computer locks or sleeps. You can turn that off for each of them.",
  keepWindow: "Keep the app unlocked",
  keepExtension: "Keep the browser extension unlocked",
  keepNote: "The Lock button, signing out of this computer and shutting it down always lock Ward.",
  keepFailed: "That was not changed. Try again.",
  askTitle: (browser: string) => `Unlock Ward in ${browser}`,
  askBody: (code: string) => `The extension is asking to be opened. Go on only if it shows the code ${code}. This unlocks the extension, not this window.`,
  waiting: (browser: string) => `Ward in ${browser} is waiting for you. What you have open here is kept.`,
  waitingShow: "Show",
  askSubmit: "Unlock the extension",
  askRefuse: "Not now",
  askWrong: "That password did not open it. Try again.",
  password: "Master password",
  allowTitle: (kind: string, site: string) => `Fill ${kind} on ${site}?`,
  allowBody: (browser: string) => `The extension in ${browser} is waiting for you.`,
  allowKinds: { code: "a one-time code", card: "a card", address: "an address" } as Record<string, string>,
  allow: "Allow",
  deny: "Don't allow",
};

/** The lock screen's way on when the master password is forgotten: reset at the website, then the new one here. */
export const forgotCopy = {
  link: "Forgot master password?",
  resetTitle: "Choose a new master password",
  resetBody: "The website opens in your browser. You need your recovery code and your Cloudflare account. Come back here when you have a new password.",
  haveNew: "I have a new password",
  openTitle: "Type your new master password",
  openBody: "It opens the vault on this computer. Nothing here is replaced.",
  refusals: {
    login_refused: "That is not your new master password. Try again.",
    header_old: "Your new password has not reached your server yet. Open Ward on the website once, then try again.",
    other_account: "That is another account than this vault's. Sign in with the account this vault belongs to.",
    not_synced: "This vault never synced, so a password from the website cannot open it.",
    other_root: "The new password does not fit the vault on this computer. Nothing here was changed.",
    header_untrusted: "Your server sent something none of your devices signed. Nothing here was changed.",
  },
} as const;

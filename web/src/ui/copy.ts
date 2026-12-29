// Wording. Desktop strings are shared from the desktop copy file (a plain object with no imports); the few strings that
// exist only on the web are added here. No view hard-codes a product string.
import { COPY as DESKTOP } from "@desktop/copy";

export const COPY = {
  ...DESKTOP,
  web: {
    enrollTitle: "Create your vault in this browser",
    enrollBody: "Your vault is made here, in this browser.",
    noVaultTitle: "No vault in this browser",
    sessionNote: "This is a temporary session. Locking clears keys and decrypted data from this tab.",
    unsupported: "This browser cannot run the vault. Use a current Chrome, Edge, Firefox or Safari, or the native app.",
    kdfUnsupported: "This browser cannot allocate the memory this vault needs to unlock. Use another browser or device.",
    memory: "The browser ran out of memory for the vault. Close other tabs and try again.",
    storageBlocked: "Browser storage is unavailable (private mode or blocked). Ward cannot keep a vault here.",
    lockedIdle: "Locked after 5 minutes without activity.",
    sync: "Sync", syncNotConfigured: "Sync is not set up yet", syncOff: "Changes are kept in this browser only.",
    devicesTitle: "Devices", devicesBody: "This browser and its sync. Add or remove a device in Ward on your computer.",
    places: "Places", folders: "Folders", tools: "Tools", vault: "Vault", allItems: "All items", columnTitle: "Title", columnFolder: "Folder",
    more: (n: number) => `${n} more items. Search to narrow the list.`, close: "Close", cloudflare: "Cloudflare", connected: "Connected", notConnected: "Not connected",
    rotationOwed: "A removed device still holds the old key. Lock, then unlock with your master password to replace it.",
    thisBrowser: "This browser", accountId: "Account",
    search: "Search vault", results: "Results", newItem: "New item", noSelection: "Select an item or create one.",
    showing: (n: number) => (n === 1 ? "1 item" : `${n} items`),
    copyFailed: "The browser did not allow copying.",
    saveItem: "Save item", saved: "Saved.",
    deleteConfirm: "Delete", errorGeneric: "That did not work. Try again.",
  },
} as const;

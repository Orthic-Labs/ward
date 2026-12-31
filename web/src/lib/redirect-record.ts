/**
 * The record of a trip to another site: sealed for the whole browser, with its key in the tab that left. A tab without
 * the key is not the one that comes back: it has no record, whatever its address says, and must not end the trip.
 */
export interface RedirectRecord { tabKey: string; sealed: string }

export const redirectRecord = (browser: Storage, tab: Storage, sealedName: string, tabKeyName: string) => ({
  read(): RedirectRecord | undefined {
    const tabKey = tab.getItem(tabKeyName);
    const sealed = browser.getItem(sealedName);
    return tabKey && sealed ? { tabKey, sealed } : undefined;
  },
  keep(tabKey: string, sealed: string): void {
    tab.setItem(tabKeyName, tabKey);
    browser.setItem(sealedName, sealed);
  },
  forget(): void {
    tab.removeItem(tabKeyName);
    browser.removeItem(sealedName);
  },
});

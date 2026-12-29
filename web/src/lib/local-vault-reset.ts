// Inspects and safely erases an empty local browser vault when this browser holds no Secret Key
// (and no passkey unlock) on the device. Never erases a vault that holds saved items, pending
// changes, sync history, or a passkey record.

export interface LocalVaultDbNames {
  readonly dbName: string;
  readonly enrollDbName: string;
  readonly blockedMessage: string;
}

const DEFAULT_NAMES: LocalVaultDbNames = {
  dbName: "ward-ciphertext",
  enrollDbName: "ward-enroll",
  blockedMessage: "Close the other Ward tabs and try again.",
};

export interface LocalVaultInspection {
  readonly hasVault: boolean;
  readonly canStartOver: boolean;
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Browser storage request failed."));
  });
}

/**
 * Opens an existing IndexedDB database without creating it if it does not exist yet.
 * Returns `null` when the database does not exist.
 */
function openExistingDatabase(factory: IDBFactory, name: string, blockedMessage: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let notFound = false;
    const open = factory.open(name);
    open.onupgradeneeded = (ev) => {
      if (ev.oldVersion === 0) {
        notFound = true;
        try {
          open.transaction?.abort();
        } catch {
          // Ignore abort errors; onerror will resolve null via `notFound`.
        }
      }
    };
    open.onsuccess = () => {
      if (notFound) {
        open.result.close();
        resolve(null);
        return;
      }
      resolve(open.result);
    };
    open.onerror = () => {
      if (notFound) {
        resolve(null);
        return;
      }
      reject(open.error ?? new Error("Browser storage could not be opened."));
    };
    open.onblocked = () => reject(new Error(blockedMessage));
  });
}

function deleteDatabase(factory: IDBFactory, name: string, blockedMessage: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("Browser storage could not be erased."));
    req.onblocked = () => reject(new Error(blockedMessage));
  });
}

/**
 * Inspects whether this browser holds a local vault that is empty (no saved revisions, no pending
 * ops, no sync state) and has no passkey unlock stored on this device.
 */
export async function inspectLocalEmptyVault(
  factory: IDBFactory | undefined = globalThis.indexedDB,
  names: LocalVaultDbNames = DEFAULT_NAMES,
): Promise<LocalVaultInspection> {
  if (!factory) {
    return { hasVault: false, canStartOver: false };
  }

  const vaultDb = await openExistingDatabase(factory, names.dbName, names.blockedMessage);
  if (!vaultDb) {
    return { hasVault: false, canStartOver: false };
  }

  let hasVault = false;
  let isEmpty = false;
  try {
    const storeNames = vaultDb.objectStoreNames;
    if (storeNames.contains("meta")) {
      const stores = ["meta", "revisions", "pending", "sync"].filter((s) => storeNames.contains(s));
      const tx = vaultDb.transaction(stores, "readonly");
      const meta = await reqPromise(tx.objectStore("meta").get("vault"));
      hasVault = meta !== undefined;
      if (hasVault) {
        const revisionsCount = storeNames.contains("revisions")
          ? await reqPromise(tx.objectStore("revisions").count())
          : 0;
        const pendingCount = storeNames.contains("pending")
          ? await reqPromise(tx.objectStore("pending").count())
          : 0;
        const syncState = storeNames.contains("sync")
          ? await reqPromise(tx.objectStore("sync").get("syncState"))
          : undefined;
        isEmpty = revisionsCount === 0 && pendingCount === 0 && syncState === undefined;
      }
    }
  } finally {
    vaultDb.close();
  }

  if (!hasVault || !isEmpty) {
    return { hasVault, canStartOver: false };
  }

  const enrollDb = await openExistingDatabase(factory, names.enrollDbName, names.blockedMessage);
  if (enrollDb) {
    try {
      if (enrollDb.objectStoreNames.contains("prf")) {
        const tx = enrollDb.transaction("prf", "readonly");
        const prf = await reqPromise(tx.objectStore("prf").get("this"));
        if (prf !== undefined) {
          return { hasVault: true, canStartOver: false };
        }
      }
    } finally {
      enrollDb.close();
    }
  }

  return { hasVault: true, canStartOver: true };
}

/**
 * Stops vault/enroll workers so no IndexedDB handles remain open, verifies the stored vault is
 * still an empty local vault with no passkey on this device, and deletes the local databases.
 * Returns `true` if erased, or `false` if refused because the vault is not empty or has a passkey.
 */
export async function eraseLocalEmptyVault(
  stopWorkers: () => void,
  factory: IDBFactory | undefined = globalThis.indexedDB,
  names: LocalVaultDbNames = DEFAULT_NAMES,
): Promise<boolean> {
  if (!factory) return false;
  stopWorkers();
  const status = await inspectLocalEmptyVault(factory, names);
  if (!status.canStartOver) {
    return false;
  }
  await deleteDatabase(factory, names.dbName, names.blockedMessage);
  await deleteDatabase(factory, names.enrollDbName, names.blockedMessage);
  return true;
}

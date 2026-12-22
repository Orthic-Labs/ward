export const browsersCopy = {
  title: "Browser extension",
  body: "Let the RightPass extension use this app in the browsers on this computer.",
  connect: "Connect browsers",
  disconnect: "Disconnect",
  working: "Working…",
  failed: "The browsers could not be changed. Nothing else was affected.",
  name: { chrome: "Chrome", chromium: "Chromium", brave: "Brave", edge: "Edge", firefox: "Firefox" } as Record<string, string>,
  state: {
    present: "Connected",
    written: "Connected",
    absent: "Not connected",
    removed: "Not connected",
    foreign: "Used by another copy of the app; left as it is",
    failed: "Could not be changed",
    skipped: "Not installed",
    not_bundled: "Not supported in this version",
  },
};

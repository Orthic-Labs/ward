# Qualify the RightPass tester on Linux

This is a **candidate tester** check, not an installed app, release, GUI,
mobile, or backup-format migration check. Linux is eligible for the
headless engine/command and synthetic backup/restore journeys (J-001 and
J-008). They do not run against an installed application or the daily
profile, and no fixture credentials go in arguments or evidence.

Use a disposable, non-root Ubuntu 24.04 Linux account with a clean
**main checkout directory** at the exact candidate commit. Gate refuses
compiles from secondary worktrees. Authenticate and install the frozen
resolved dependencies before qualification; unavailable RightKit
registry units or stale locks must stop the run, not be replaced by
local source, stubs, or a prior built frontend.

The tester links the native Tauri host, even though these two journeys
invoke only its engine. The Linux runner needs its build toolchain and
GTK/WebKit development libraries. On a fresh Ubuntu 24.04 runner,
use the same native dependency family as the RightKit Linux Tauri
builds: `pkg-config`, `libglib2.0-dev`, `libgtk-3-dev`,
`libwebkit2gtk-4.1-dev`, `libsoup-3.0-dev`,
`libjavascriptcoregtk-4.1-dev`, `libayatana-appindicator3-dev`,
`librsvg2-dev`, and `libxdo-dev`; ensure any locked audio crates have
their ALSA headers as well. Use the app's pinned Cargo, Go, Node and pnpm
versions.

Both engine journeys need a D-Bus session bus with an unlocked Secret
Service `default` collection: the engine keeps the vault Secret Key
there and fails closed without one. Install `dbus-daemon` and
`gnome-keyring`, and start a throwaway session as below, only in the
disposable account. Neither Xvfb nor that session is installed GUI
evidence.

From the review candidate checkout, run:

```sh
set -eu
sha=$(git rev-parse HEAD)
receipt=$(mktemp -d)
gate build . --commit "$sha" --workspace rightpass-dev --workspace qa-go
gate stored . --commit "$sha" --to build --workspace qa-go > "$receipt/go-build.json"
gate stored . --commit "$sha" --to build --workspace rightpass-dev > "$receipt/dev-build.json"
```

The builds retain Linux `rightpass-dev/release/rightpass-dev`,
`qa-go/journeys-go` and `qa-go/qa-journeys`. Use the Gate-retained
runner after independently matching its stored digest. Run it as the
same unprivileged user, with Gate on PATH:

```sh
RIGHTPASS_QA_JOURNEYS=1 dbus-run-session -- sh -euc '
  head -c 32 /dev/urandom | base64 |
    gnome-keyring-daemon --unlock --components=secrets >/dev/null
  exec "$@"' sh /path/to/verified/qa-journeys run \
  --commit "$sha" --stored "$receipt/go-build.json" \
  --out "$receipt/journeys" --id J-001 --id J-008
```

The Go runner selects Linux via the host OS. Each journey independently
checks the matching Gate tester digest and proves its fresh data root
before it starts the engine. A refusal before engine launch is not a
restore pass. The `qa-checks` and `qa-web` workspaces are separate
checks that these two journeys do not use. Keep sanitized copies of both Gate receipts, runner
result and Linux distribution/architecture with the candidate SHA.

This does **not** add a GitHub Linux desktop job: the current generated
`ci.yml` native matrix is macOS/Windows and runs to compile, while the
Ubuntu Web and extension jobs do not exercise the Linux Tauri app.
The commands above are the explicit Linux qualification path once
registry locks and the host are ready. Keep GUI journeys and the
installed-app refusal case off the Linux manifest until a real supported
desktop/GUI session, clipboard/AX contracts, and an installed-artifact
identity are separately qualified.

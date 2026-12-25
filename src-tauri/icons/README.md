Source artwork lives in `assets/brand/ward.svg`. Run `pnpm exec tauri icon assets/brand/ward.svg -o <output>` from the repo root and copy the matching PNG and ICO files here.

For both macOS hosts, render the ICNS from a copy with viewBox `-25 -25 250 250` for Dock margins. iOS uses a full-bleed opaque RGB export without rounded corners. Android uses the white path on a separate adaptive background.

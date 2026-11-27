---
name: Pocket Receipt
purpose: Print ESC/POS receipts and adhesive labels over Web Bluetooth
type: webapp
---

# Pocket Receipt

Pair a Bluetooth Low Energy ESC/POS printer to print plain-text receipts or design monochrome labels. Labels are intended for continuous adhesive rolls and never send a cutter command. Receipt mode keeps cutting optional.

Open the app directly in a supported Chrome or Edge browser over HTTPS, not inside a preview iframe. Use the printer setup fields if your printer needs different BLE UUIDs or a different write chunk size. Label preview approximates output at 8 dots/mm (about 203 dpi). No backend is required.

## Development

From this directory, run `bun install --frozen-lockfile` and `bun run dev`. Open the localhost URL printed by Vite directly in the browser; localhost is a secure context for Web Bluetooth. `bun run build` type-checks the source and writes the static site to `dist/`.

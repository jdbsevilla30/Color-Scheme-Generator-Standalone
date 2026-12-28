# Color Scheme Generator

Build color palettes, test them in responsive website previews, and export themes for web projects or Figma. The workspace uses React, shadcn/ui, Tailwind CSS v4, and Vite.

- Generate 1–100 colors using seven harmonies. Edit, lock, add, and remove swatches, or extract colors from a local image.
- Assign semantic color roles, check contrast, and preview four website templates with custom typography in light and dark modes.
- Restore recent palettes, share palette and design links, or export a website ZIP, Design JSON, and Tailwind or shadcn/ui theme CSS.
- Open a separate preview window, or use Cloudflare Workers for live viewer sessions with optional passwords and owner-controlled exports.

## Install and develop

Use Node.js 22.19 or later on the 22.x line, or Node.js 24 or later, with npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Palette generation uses [The Color API](https://www.thecolorapi.com/) over the network without an API key. Image extraction, saved palettes, link encoding, previews, and static exports run in the browser. The standard workspace requires no environment configuration. Use HTTPS or localhost for clipboard access.

## Production build

```sh
npm run build
npm run preview
```

The static build writes to `dist/`, uses relative asset paths, and supports standard share links and the local preview window. Run `npm run build:live` to build the frontend with live collaboration enabled.

### Local live collaboration

```sh
npm run dev:live
```

Open `http://127.0.0.1:8787/`. In **Share preview**, enable **Live Preview**, start a session, and open the copied link in a separate browser context. Wrangler runs the Worker, static assets, and the SQLite-backed Durable Object locally.

### Figma integration

Run `npm run build:figma` and import `figma-plugin/dist/manifest.json` as a development plugin in Figma Desktop. Use exported Design JSON to create editable frames, styles, and variables. [Figma plugin setup and testing](figma-plugin/README.md)

## Verification

```sh
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run test:browser
npm run test:live
```

The type check covers the frontend, shared browser modules, and build and Playwright configuration. Unit tests cover design validation, links, exports, the live protocol, and the Figma adapter. Playwright builds and serves production assets to test the workspace and local live sessions.

## Repository structure

| Path | Contents |
| --- | --- |
| `src/components/` | React workspace and shadcn/ui components |
| `src/lib/` | Palette generation, local image extraction, contrast, and snapshots |
| `src/design/` | Shared website templates, rendering, and exports |
| `src/live/` and `worker/` | Live collaboration client and Cloudflare service |
| `figma-plugin/` | Editable Figma import |
| `tests/` | Unit tests and Chromium integration suites |
| `public/` | Static hosting headers and license notices |

See [credits and license notices](NOTICE.md).

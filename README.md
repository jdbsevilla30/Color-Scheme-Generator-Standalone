# Color Scheme Generator

Build color palettes, test them in responsive website previews, and export themes for web projects or Figma. The workspace uses React, shadcn/ui, Tailwind CSS v4, and Vite.

- Generate 1–100 colors using seven harmonies. Edit, lock, add, and remove swatches, or extract colors from a local image.
- Explore shade scales and linear, radial or mesh gradients. Use Smart Auto or assign colors manually. Check contrast and simulate color vision differences.
- Customize 17 website templates in light and dark modes. Edit copy, typography, artwork, spacing, controls and individual element colors. Preview at 375, 768, 1440 or 1920 × 1080 pixels.
- Reopen saved sessions and recent palettes. Share a snapshot, open a local preview window or invite live viewers with optional passwords and owner-controlled exports.
- Download a responsive website, a design system with React components, a PNG or PDF brand kit, or a local Figma plugin and editable Design JSON.

See the [changelog](CHANGELOG.md) for release notes.

## Install and develop

Use Node.js 22.19 or later on the 22.x line, or Node.js 24 or later, with npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Palette generation uses [The Color API](https://www.thecolorapi.com/) over the network without an API key. Image extraction, saved palettes, link encoding, previews, and static exports run in the browser. The standard workspace requires no environment configuration. Use HTTPS or localhost for clipboard access.

## Edit a palette and check a website

Locks keep a color in place during generation and image import. You can still edit or remove it. **Undo deletion** restores the last removed color, its lock and its links until you change the palette or linked settings again. If the source has too few distinct colors, the previous palette stays available.

Keyboard users can tab from **Copy palette link** to shortcuts for **Color tools** and **Website preview**. **Review fixes** opens the failing color checks first and shows the affected theme, ratio and available fixes.

On narrow screens, **Customize website → Fit to screen** opens the current design at the available width. Closing the preview returns to the edited field. The selected viewport stays in effect for the overview and exports. Each tab explains which edits a reset will clear before asking for confirmation.

## Save, share and export

**Projects** keeps named designs in folders, with autosave, version history and comments on designs or swatches. Open **Cloud** in the live build to sync a library across devices. **Share project** creates a revocable link for a viewer, commenter or editor. Keep your private library link for your own devices. See the [Phase 5 guide](docs/phase-5.md).

**Sessions** saves up to 30 visits in this browser, including the generator, website settings and resized uploads. A shared link opens its own design. After an edit, reloading resumes the saved work if browser storage is available. **Recent palettes** keeps up to 12 palettes separately.

**Copy palette link** shares the palette and its settings. **Copy preview link** includes the website text, colors and layout. For a project on this device, **Share project → Copy preview link** creates a snapshot without project history or uploaded images.

**Open live preview** follows edits in a local window. **Share preview** can start a remote session when the live service is configured. While sharing, switching to a different saved session also updates the viewers. End the live session before opening private work.

**Live Preview** asks the host and guests for display names. **Live chat** opens automatically for the host and anyone with chat access. Under **People**, choose **Can chat**, **Read only** or **No chat** for any guest. Choose **Only approved guests** to keep new browsers out of chat until you grant access. Guests can rename themselves, leave the preview and return with the original link while the session is active. See the [Phase 6 guide](docs/phase-6.md).

Preview links and remote viewers use preset artwork. Uploaded files and image descriptions stay out of links, live updates and viewer downloads. The editor's own website ZIP and Design JSON include resized uploads, so review those files before sharing them.

| In Website preview | What you get |
| --- | --- |
| **Export design** | Website ZIP with HTML, CSS, Design JSON and Tailwind v4 and shadcn/ui themes, or a copy of an individual file |
| **Design system → Tokens** or **Components** | Both themes, color and size tokens, reusable React components, CSS, Tailwind v4 utilities and an offline example in the system ZIP |
| **Design system → Brand kit** | A palette, typography and example layouts in PNG or PDF |
| **Design system → Figma** | A plugin ZIP and the page layout in `design.json` |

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

Open `http://127.0.0.1:8787/`. In **Projects → Cloud**, create a project and try a **Share project** link in a separate browser profile. For a temporary viewing session, open **Share preview**, enable **Live Preview** and start a session. Wrangler runs the Worker, static assets and both SQLite-backed Durable Objects locally.

### Figma integration

Extract the plugin ZIP from **Design system → Figma**, or run `npm run build:figma` to build it in `figma-plugin/dist/`. Import `manifest.json` as a development plugin in Figma Desktop. Load `design.json` to create editable frames, components, styles and variables. See [Figma plugin setup and testing](figma-plugin/README.md).

## Verification

```sh
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run test:browser
npm run test:live
npm run test:projects
```

The type check covers the frontend, shared browser modules, and build and Playwright configuration. Unit tests cover design validation, links, exports, the live protocol, and the Figma adapter. Playwright builds and serves production assets to test the workspace and local live sessions.

## Repository structure

| Path | Contents |
| --- | --- |
| `src/components/` | React workspace and shadcn/ui components |
| `src/lib/` | Color tools, image processing, accessibility checks and local sessions |
| `src/projects/` | Project library, version history, collaboration and access controls |
| `src/design/` | Templates, shared design data, website rendering, design system and brand kit exports |
| `src/live/` and `worker/` | Live collaboration client and Cloudflare service |
| `figma-plugin/` | Editable Figma import |
| `tests/` | Unit tests and Chromium integration suites |
| `public/` | Static hosting headers and license notices |

See [credits and license notices](NOTICE.md).

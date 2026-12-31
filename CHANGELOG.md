# Changelog

## Unreleased

### Live Preview sessions

- Enter a display name to start or join a session. Names show **(Host)** or **(Guest)**. A guest’s name change appears in chat history, and earlier messages keep the original name.
- Chat opens automatically for the host and guests with access, including guests who receive approval during a session.
- Guests can choose **Leave session** or close the tab. Reopening the original link in the same browser restores their name and permissions while the session is active.

## 2026-12-31 · Phase 6

### Shared Live Preview and chat

- Shared previews now fill the viewer’s window on desktop and mobile. Hide the toolbar for an edge-to-edge view or use **Match editor** to inspect the owner’s selected device size. Chat and available exports stay in the toolbar.
- Chat in a shared preview, choose a display name and see who is online. Typing indicators, unread counts and emoji reactions help you follow the conversation.
- Pin a comment to an element on the page. Select the pin in chat to find the same element in your preview.
- Open **Live chat → People** to give one guest **Can chat**, **Read only** or **No chat**. All three keep the live design connected. Remove a guest separately to disconnect their preview.
- Choose **Only approved guests** to review new browsers before they can read messages, or turn chat off for the whole session. The service clears chat when the session ends, expires or is revoked.

See the [Live Preview chat guide](docs/phase-6.md) for guest identity, access and retention. [Compare Phase 5 and Phase 6](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/compare/5f18b2d...cce7310).

## 2026-12-31 · Phase 5

### Projects and collaboration

Open **Projects** in the [hosted editor](https://color-scheme-generator-live.color-scheme-generator.workers.dev/) to save a design, invite collaborators or return to an earlier version.

- Save designs in named projects and folders on this device or in a private cloud library. Your personal session and recent palettes stay separate.
- Review up to 40 versions per project. Pin up to 12 milestones by naming them. Restoring a version creates a new one and keeps the discussion intact.
- Comment on a design, section or swatch. Each swatch thread records the color and version you reviewed. Reply, resolve or reopen the thread as work progresses.
- Invite viewers, commenters and editors with separate links. Revoke a role’s link to disconnect everyone using it. Uploaded artwork and image descriptions stay on your device.
- Edit together in real time. Independent changes merge automatically. For conflicting edits, choose which design to keep or save a local copy.
- Switching projects pauses the current Live Preview. Reopening the original project resumes its preview while the session is active.

The link in **Sync devices** grants full access to your library. Keep it private and use **Share project** for invitations.

See the [project guide](docs/phase-5.md) for setup, permissions and recovery.

[Deployed source](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/tree/c7e71ec1dd738b2956f6eb4d7b9e4df3e018601f) · [Compare Phase 4 and Phase 5](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/compare/971f7f1...c7e71ec)

## 2026-12-30 · Phase 4

### Design systems and exports

- Open **Design system** to inspect both themes and try reusable components. Download a ZIP with design tokens, CSS, Tailwind v4 utilities, React components and an offline example.
- Export a **Brand kit** as a PNG or single-page PDF with your logo, palette, typography and sample layouts.
- Download the Figma plugin and Design JSON from the editor. The plugin creates editable Auto Layout frames, components, text styles and variables for all 17 templates.
- Copied CSS and React code now match the downloaded files across Windows and Unix line endings.

### Website editor and color tools

- Choose from 17 templates, up from four. New options include the [Restaurant and Event pages](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/pull/1) and a separate **Café & bakery** template.
- Edit text, artwork, individual colors, spacing, corners and shadows under **Customize website**. Preview the result at 1920 × 1080 or use the existing desktop, tablet and mobile sizes.
- Use **Smart Auto** to assign readable colors, or choose swatches manually. Explore 11 shades per color, apply linear, radial or mesh gradients, check contrast and simulate color vision differences.
- Resume work after a reload or open **Sessions** to restore up to 30 visits saved in this browser.

### Live sharing

- Viewers now see website edits, gradients, theme changes and resets. Opening another saved session while sharing also changes what viewers see.
- Preview links and live sessions use preset artwork. Uploaded images and their descriptions stay out of viewer downloads. The editor’s website ZIP and Design JSON include resized uploads.

### Contributing

- Changes to `main` now require a pull request. An approving review is optional.

[Phase 4 pull request](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/pull/2) · [Compare releases](https://github.com/jdbsevilla30/Color-Scheme-Generator-Standalone/compare/1e42df0...0fd8e15)

## 2026-12-28 · Initial Standalone release

- Generate, edit and save palettes, extract colors from images and preview four responsive website templates.
- Share a snapshot or a live preview with optional password protection, expiration and export permissions.
- Export a website ZIP, Design JSON or theme CSS for Tailwind and shadcn/ui.

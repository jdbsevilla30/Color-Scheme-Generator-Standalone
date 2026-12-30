# Changelog

## Unreleased · Phase 5

### Projects and collaboration

- Organize designs in named projects and folders. Open a project without replacing your personal session or recent palettes.
- Preview autosaves, pin named versions and restore a previous design as a new version. Feedback stays with the project.
- Leave a comment on a design, section or swatch. Reply to a thread and resolve or reopen it.
- In the live build, sync a private library across devices and invite viewers, commenters or editors with revocable project links. Uploaded artwork stays local.
- Edit together with online counts and automatic merging of independent changes. Review conflicting edits, keep either design or save a local copy.

See the [project guide](docs/phase-5.md) for setup, permissions and recovery.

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

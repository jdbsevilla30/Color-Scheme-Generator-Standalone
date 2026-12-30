# Color Scheme Generator for Figma Design

Import the website shown in the generator into an editable Figma file. The plugin runs locally and its manifest disables network access.

## Install from the generator

1. In **Website preview**, choose **Export design → Export to Figma…**. Select **Download Figma plugin** and extract `figma-plugin.zip` to a folder you can keep.
2. Open the Figma desktop app. In **Plugins → Development → Import plugin from manifest**, select the extracted `manifest.json`. Keep `main.js` and `ui.html` beside it. Figma also has a [guide to local development plugins](https://help.figma.com/hc/en-us/articles/360042786733-Create-a-classic-plugin-for-development).
3. In the generator, choose the template, viewport and website theme. Choose **Download Design JSON** or **Copy Design JSON**. The website ZIP contains the same `design.json`. The separate `tokens.json` in the design system ZIP has no page layout.
4. Open a Figma Design file you can edit. Run **Plugins → Development → Color Scheme Generator**, choose the JSON file or paste its contents, then select **Create editable design**.

The JSON can include resized logo and hero images. Importing creates layers containing those images in the destination file. Check who has access to that file before importing private artwork.

## What to expect

- A new Auto Layout frame at 375, 768, 1440 or 1920 px grows vertically with the content. The plugin selects the frame and places a component library beside it. Repeating the import creates a separate copy. Use **Undo** to revert an import.
- The library contains primary and secondary buttons, a text input, a card and four status notices. Matching page elements are instances. Edit the source components or change the text on an instance.
- Local [color variables and modes](https://developers.figma.com/docs/plugins/api/VariableCollection/) start in the website theme. If a second mode is unavailable, the plugin puts alternate colors in a separate group and reports this in the import window. Spacing and radius variables control shared dimensions.
- The plugin creates local text styles for the active viewport. It reports [font substitutions](https://developers.figma.com/docs/plugins/working-with-text/) when an exact match is unavailable. Install the selected families before import for the closest match.
- Preset graphics become vector layers. The plugin prepares uploaded graphics as [PNG image fills](https://developers.figma.com/docs/plugins/api/properties/figma-createimage/). Tint on an uploaded logo is baked into its pixels.
- This is a static layout. Browser wrapping, image cropping, gradient geometry, shadows and controls can differ. Switching variable modes updates bound colors. Reimport after changing templates, viewport, gradient or artwork in the generator.

## Build from the repository

Run these commands from the repository root.

```sh
npm ci
npm run build:figma
```

Import `figma-plugin/dist/manifest.json` from the generated folder. Rebuild after editing the plugin. The source manifest in `figma-plugin/` points to modules that need bundling first.

`npm run dev` serves the downloadable archive at `/figma-plugin.zip`. `npm run build` writes `dist/figma-plugin.zip` for static hosts. Both use the same build function as the standalone plugin.

## Verify an import

Run `npm test` for the adapter tests and `npm run test:browser` for the plugin archive, import window and template checks. These checks use a simulated Figma API.

For a desktop check, import a design with a custom heading and a logo in a disposable Figma file. Inspect the selected frame width, edit the heading, change a bound color and check the component instances. Undo the import and confirm that the existing artwork is intact.

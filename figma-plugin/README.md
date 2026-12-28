# Color Scheme Generator for Figma Design

From the repository root, run `npm ci` and `npm run build:figma`. The local plugin is in `figma-plugin/dist`. In the Figma desktop app, open an editable Figma Design file. From the Plugins menu, choose **Development → Import plugin from manifest** and select `figma-plugin/dist/manifest.json`. Run **Color Scheme Generator** from Development. The manifest identifies this local development build. Use a Figma-assigned ID for publishing. [Figma development plugin setup](https://help.figma.com/hc/en-us/articles/360042786733-Create-a-classic-plugin-for-development)

In the website workspace, select a template and viewport. Choose **Export design → Copy Design JSON**, or extract `design.json` from the downloaded website ZIP. Paste the JSON or select the file in the plugin and choose **Create editable design**. Import runs locally. The plugin selects the new frame and places its component masters to the right.

The page frame uses the saved width of 1440, 768, or 375 px. Each import creates a local collection of semantic color variables and named text styles. The design uses editable text, nested Auto Layout frames, and component instances for recurring cards, buttons, and controls. Text overrides preserve the sample copy. The UI reports any font family or weight substitutions.

## Browser differences

- The browser uses a responsive grid, flexible content widths, and browser line wrapping. Figma uses a fixed width, explicit Auto Layout rows, and approximated text widths. Reimport at another preset to see that preset in Figma.
- Figma uses the installed or available font styles. Text metrics, line wrapping, browser antialiasing, and CSS effects can differ. The viewport is a layout width in Figma, with enough height for the full page.
- The stationery previews use editable paper shapes in Figma. They share a common shape in the product component. Browser-specific proportions, focus outlines, and control states are approximated.
- Forms, links, filters, and store actions are static representations in Figma. The sample website uses native HTML controls.

## Editor smoke test

1. Import each of the four website exports. Check the selected frame width and named layer hierarchy. Import the same template at both another desktop or tablet width and at 375 px.
2. Edit a heading and change an Auto Layout gap. In the local variable collection, change **accent** and check the bound button. Change a compatible component’s padding on the component shelf and check its instances.
3. Import a design with a weight or family unavailable in the editor. Check the substitution in the plugin and inspect the linked text style.
4. Import an invalid JSON object. Check that the previous design and resources are still present and that a new frame was not created. Undo a successful import and check that its frame, component shelf, variables, and styles are removed together.

The repository tests the plugin model and adapter against the shared export fixtures and a mock Figma API. The Figma desktop smoke test requires an editable Design file in the desktop app.

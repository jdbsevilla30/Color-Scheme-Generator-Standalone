import js from "@eslint/js"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"

export default [
  { ignores: ["**/dist/**", "**/.wrangler/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
  },
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error" },
  },
  {
    files: ["src/**/*.jsx"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    // The JavaScript type check detects unused JSX imports and components.
    rules: { "no-unused-vars": "off" },
  },
  {
    files: ["tests/**/*.spec.js", "tests/fixtures.js", "figma-plugin/ui.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["worker/**/*.js"],
    languageOptions: {
      globals: { ...globals.worker, WebSocketPair: "readonly", WebSocketRequestResponsePair: "readonly" },
    },
  },
  {
    files: ["figma-plugin/{adapter,main}.js"],
    languageOptions: { globals: { figma: "readonly", __html__: "readonly" } },
  },
]

import { expect, test } from "@playwright/test"
import { compile } from "tailwindcss"
import { exportFiles } from "../src/design/exports.js"
import { fixture } from "./fixtures.js"

test("exported tokens compile into Tailwind v4 and shadcn-style utilities", async ({ page }) => {
  const design = fixture({ typography: { heading: { font: "serif" }, body: { font: "mono" } } })
  const exported = exportFiles(design, "")
  const tailwind = await compile("@tailwind utilities;\n" + exported["tailwind-theme.css"])
  const shadcn = await compile("@tailwind utilities;\n" + exported["shadcn-theme.css"])
  const css = [
    tailwind.build(["bg-site-background", "text-site-text", "font-heading"]),
    shadcn.build(["bg-primary", "text-primary-foreground", "border-input", "ring-ring", "font-body"]),
  ].join("\n")
  await page.setContent(`<style>${css}</style>
    <main class="bg-site-background text-site-text font-heading">
      <button class="bg-primary text-primary-foreground font-body">Continue</button>
      <input class="border-input ring-ring" aria-label="Sample input">
    </main>`)
  await expect(page.locator("main")).toHaveCSS("background-color", "rgb(251, 249, 255)")
  await expect(page.locator("main")).toHaveCSS("color", "rgb(37, 33, 58)")
  await expect(page.locator("main")).toHaveCSS("font-family", "Georgia, serif")
  await expect(page.getByRole("button")).toHaveCSS("background-color", "rgb(118, 82, 205)")
  await expect(page.getByRole("button")).toHaveCSS("color", "rgb(255, 255, 255)")
  await expect(page.getByRole("textbox")).toHaveCSS("border-top-color", "rgb(190, 184, 205)")
})

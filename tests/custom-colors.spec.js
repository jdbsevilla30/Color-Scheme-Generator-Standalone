import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { strFromU8, unzipSync } from "fflate"
import { shareUrl } from "../src/lib/snapshots.js"

const url = process.env.PREVIEW_TEST_URL ?? "http://127.0.0.1:4174/"

test("custom swatches and role assignments survive generation, sharing, and export", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.route("https://www.thecolorapi.com/scheme?**", async (route) => {
    const { searchParams } = new URL(route.request().url())
    const count = Number(searchParams.get("count"))
    await route.fulfill({
      json: {
        mode: searchParams.get("mode"),
        colors: Array.from({ length: count }, (_, index) => ({
          hex: { value: "#" + (0x123450 + index).toString(16) },
        })),
      },
    })
  })
  await page.goto(url)
  const palette = page.getByRole("list", { name: "Palette colors" })
  const dialog = page.getByRole("dialog")
  const add = page.getByRole("button", { name: "Add custom color", exact: true })
  const hex = dialog.getByRole("textbox", { name: "Hex color" })
  const save = dialog.getByRole("button", { name: "Add color", exact: true })

  await add.click()
  await hex.fill("invalid")
  await save.click()
  await expect(dialog.getByRole("alert")).toHaveText("Enter 3 or 6 hex digits.")
  await expect(hex).toBeFocused()
  for (const custom of ["#fed", "#7ac", "#bc8", "#fda", "#ddd"]) {
    await hex.fill(custom)
    await save.click()
    await expect(dialog).toBeHidden()
    await expect(add).toBeFocused()
    if (custom !== "#ddd") await add.click()
  }
  await expect(palette.getByRole("listitem")).toHaveCount(10)
  await expect(palette.getByRole("button", { name: "Copy color 6: #FFEEDD" })).toBeVisible()
  await add.click()
  await hex.fill("  feD  ")
  await save.click()
  await expect(dialog.getByRole("alert")).toHaveText("#FFEEDD is already in the palette.")
  await expect(hex).toBeFocused()
  await page.keyboard.press("Escape")

  await palette.getByRole("button", { name: "Edit color 1", exact: true }).click()
  await palette.getByRole("textbox", { name: "Hex for color 1" }).fill("#fed")
  await palette.getByRole("button", { name: "Save color 1" }).click()
  await expect(palette.getByRole("alert")).toHaveText("#FFEEDD is already in the palette.")
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Add custom role color" }).click()
  await dialog.getByLabel("Color role", { exact: true }).selectOption("background")
  await hex.fill("#ffeedd")
  await save.click()
  await expect(dialog.getByRole("alert")).toHaveText("#FFEEDD is already in the palette.")
  await hex.fill("#ABCDEF")
  await save.click()
  await expect(palette.getByRole("listitem")).toHaveCount(11)
  await expect(page.locator("#role-background")).toHaveValue("10")
  const site = page.locator("#website-viewport iframe").contentFrame()
  await expect(site.locator("body")).toHaveCSS("background-color", "rgb(171, 205, 239)")

  await palette.getByRole("button", { name: "Unlock color 6" }).click()
  const requested = page.waitForRequest("https://www.thecolorapi.com/scheme?**")
  await page.getByRole("button", { name: "Generate palette" }).click()
  expect(new URL((await requested).url()).searchParams.get("count")).toBe("11")
  await expect(palette.getByRole("button", { name: "Copy color 6: #123455" })).toBeVisible()
  await expect(palette.getByRole("button", { name: "Unlock color 11" })).toBeVisible()
  await expect(site.locator("body")).toHaveCSS("background-color", "rgb(171, 205, 239)")

  for (const button of ["Copy palette link", "Copy preview link"]) {
    await page.getByRole("button", { name: button, exact: true }).click()
    await expect(page.getByText(button === "Copy palette link" ? "Palette link copied." : "Preview link copied.")).toBeVisible()
    await page.goto(await page.evaluate(() => navigator.clipboard.readText()))
    await expect(palette.getByRole("listitem")).toHaveCount(11)
    await expect(page.locator("#role-background")).toHaveValue("10")
  }

  await page.getByRole("button", { name: "Export design" }).click()
  const download = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "Download website ZIP" }).click()
  const files = unzipSync(await readFile(await (await download).path()))
  const { palette: exported } = JSON.parse(strFromU8(files["design.json"]))
  expect(exported.roles.background).toBe(10)
  expect(exported.colors[10]).toBe("#ABCDEF")
  expect(exported.locks[10]).toBe(true)

  await page.setViewportSize({ width: 375, height: 667 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test("palette size supports 1–100 colors and preserves locked swatches and their roles", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const requests = []
  await page.route("https://www.thecolorapi.com/scheme?**", async (route) => {
    const { searchParams } = new URL(route.request().url())
    const count = Number(searchParams.get("count"))
    requests.push(count)
    await route.fulfill({
      json: {
        mode: searchParams.get("mode"),
        colors: Array.from({ length: Math.max(3, count) }, (_, index) => ({
          hex: { value: "#" + (0x123400 + index).toString(16) },
        })),
      },
    })
  })
  await page.goto(url)
  const size = page.getByRole("spinbutton", { name: "Palette size" })
  const generate = page.getByRole("button", { name: "Generate palette" })
  const palette = page.getByRole("list", { name: "Palette colors" })
  const swatches = palette.getByRole("listitem")
  await expect(size).toHaveValue("5")
  await size.fill("101")
  await generate.click()
  expect(await size.evaluate((element) => element.validity.rangeOverflow)).toBe(true)
  await expect(swatches).toHaveCount(5)

  await page.getByRole("button", { name: "Add custom role color" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("textbox", { name: "Hex color" }).fill("#ABC")
  await dialog.getByRole("button", { name: "Add color", exact: true }).click()
  await palette.getByRole("button", { name: "Lock color 1", exact: true }).click()
  await size.fill("1")
  await generate.click()
  await expect(page.getByRole("alert")).toHaveText("Choose at least 2 colors to keep the locked swatches.")
  await expect(swatches).toHaveCount(6)

  await size.fill("2")
  await generate.click()
  await expect(swatches).toHaveCount(2)
  await expect(palette.getByRole("button", { name: "Copy color 2: #AABBCC" })).toBeVisible()
  await expect(page.locator("#role-accent")).toHaveValue("1")
  expect(requests).toEqual([])

  await palette.getByRole("button", { name: "Unlock color 1", exact: true }).click()
  await palette.getByRole("button", { name: "Unlock color 2", exact: true }).click()
  await size.fill("1")
  await generate.click()
  await expect(swatches).toHaveCount(1)
  await expect(page.locator("#role-accent")).toHaveValue("0")

  await size.fill("100")
  await generate.click()
  await expect(swatches).toHaveCount(100)
  expect(requests).toEqual([1, 100])
  await page.locator("#role-accent").selectOption("99")
  await expect(page.getByRole("button", { name: "Add custom color", exact: true })).toBeDisabled()
  for (const button of ["Copy palette link", "Copy preview link"]) {
    await page.getByRole("button", { name: button, exact: true }).click()
    await expect(page.getByText(button === "Copy palette link" ? "Palette link copied." : "Preview link copied.")).toBeVisible()
    await page.goto(await page.evaluate(() => navigator.clipboard.readText()))
    await expect(swatches).toHaveCount(100)
    await expect(size).toHaveValue("100")
    await expect(page.locator("#role-accent")).toHaveValue("99")
  }
})

test("palettes scroll sideways in one row after eight colors", async ({ page }) => {
  const palette = page.getByRole("list", { name: "Palette colors" })
  const swatches = palette.getByRole("listitem")
  const openPalette = (count) => page.goto(shareUrl({
    seed: "#24674E",
    harmony: "analogic",
    colors: Array.from({ length: count }, (_, index) => "#" + (0x123400 + index).toString(16)),
    locks: Array(count).fill(false),
    roles: { background: 4, text: 0, surface: 3, accent: 1 },
  }, url))

  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 })
    await openPalette(8)
    await expect(swatches).toHaveCount(8)
    expect(await palette.evaluate((list) => list.scrollWidth)).toBe(await palette.evaluate((list) => list.clientWidth))
    await expect(palette).not.toHaveAttribute("tabindex")

    await openPalette(9)
    await expect(swatches).toHaveCount(9)
    const layout = await palette.evaluate((list) => {
      const swatch = list.firstElementChild
      const hex = swatch.querySelector(".hex").getBoundingClientRect()
      const actions = swatch.querySelector(".swatch-actions").getBoundingClientRect()
      return {
        horizontalOverflow: list.scrollWidth > list.clientWidth,
        verticalOverflow: list.scrollHeight > list.clientHeight,
        rows: new Set([...list.children].map((swatch) => swatch.offsetTop)).size,
        pageWidth: document.documentElement.scrollWidth,
        actionsFit: actions.right <= swatch.getBoundingClientRect().right && (actions.left >= hex.right || actions.top >= hex.bottom),
      }
    })
    expect(layout).toEqual({ horizontalOverflow: true, verticalOverflow: false, rows: 1, pageWidth: width, actionsFit: true })

    await palette.focus()
    await expect(palette).toBeFocused()
    await page.keyboard.press("ArrowRight")
    await expect.poll(() => palette.evaluate((list) => list.scrollLeft)).toBeGreaterThan(0)
    await palette.getByRole("button", { name: "Lock color 9", exact: true }).click()
    await expect(palette.getByRole("button", { name: "Unlock color 9", exact: true })).toBeInViewport()
  }
})

test("deleting a swatch keeps the remaining locks and roles and leaves at least one color", async ({ page }) => {
  const snapshot = {
    seed: "#24674E",
    harmony: "analogic",
    colors: ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0", "#CCDDEE", "#AABBCC", "#BBCDEE", "#FFFDDD"],
    locks: [false, true, false, false, false, true, false, false, false],
    roles: { background: 8, text: 0, surface: 5, accent: 1 },
  }
  await page.goto(shareUrl(snapshot, url))
  const palette = page.getByRole("list", { name: "Palette colors" })
  const size = page.getByRole("spinbutton", { name: "Palette size" })
  const swatches = palette.getByRole("listitem")

  await expect(palette).toHaveAttribute("data-scrollable", "true")
  await palette.getByRole("button", { name: "Delete color 2", exact: true }).click()
  await expect(swatches).toHaveCount(8)
  await expect(size).toHaveValue("8")
  await expect(palette).not.toHaveAttribute("data-scrollable")
  await expect(palette.getByRole("button", { name: "Edit color 2", exact: true })).toBeFocused()
  await expect(page.getByRole("button", { name: "Undo deletion of #24674E" })).toBeVisible()
  await expect(palette.getByRole("button", { name: "Copy color 2: #BFC99F" })).toBeVisible()
  await expect(palette.getByRole("button", { name: "Unlock color 5", exact: true })).toBeVisible()
  await expect(page.locator("#role-background")).toHaveValue("7")
  await expect(page.locator("#role-surface")).toHaveValue("4")
  await expect(page.locator("#role-accent")).toHaveValue("1")
  await expect(page.getByText("#24674E deleted from the palette.")).toBeVisible()

  await page.getByRole("button", { name: "Recent palettes" }).click()
  await page.getByRole("button", { name: "Restore palette 2, #24674E" }).click()
  await expect(swatches).toHaveCount(9)
  await expect(palette.getByRole("button", { name: "Unlock color 2", exact: true })).toBeVisible()
  await expect(page.locator("#role-background")).toHaveValue("8")

  await page.goto(shareUrl({
    ...snapshot,
    colors: snapshot.colors.slice(0, 2),
    locks: snapshot.locks.slice(0, 2),
    roles: { background: 1, text: 0, surface: 1, accent: 1 },
  }, url))
  await palette.getByRole("button", { name: "Delete color 2", exact: true }).press("Enter")
  await expect(swatches).toHaveCount(1)
  await expect(palette.getByRole("button", { name: "Edit color 1", exact: true })).toBeFocused()
  await expect(page.locator("#role-background")).toHaveValue("0")
  await expect(palette.getByRole("button", { name: "Delete color 1", exact: true })).toBeDisabled()
})

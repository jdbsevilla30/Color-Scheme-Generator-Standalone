import { fontCandidates, designToFigma } from "./model.js"
import { parseDesignJson } from "../src/design/contract.js"

function rgb(hex) {
  const [r, g, b] = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
  return { r, g, b }
}

async function chooseFonts(api, typography) {
  const available = (await api.listAvailableFontsAsync()).map(({ fontName }) => fontName)
  const fonts = {}
  const substitutions = []
  for (const [role, settings] of Object.entries(typography)) {
    for (const { font, substitution } of fontCandidates(settings, available)) {
      try {
        await api.loadFontAsync(font)
        fonts[role] = font
        if (substitution) substitutions.push(`${role}: ${substitution}`)
        break
      } catch {
        // The editor may list a family even when the selected style cannot load.
      }
    }
    if (!fonts[role]) throw new Error("Figma could not load a font for " + role + ".")
  }
  return { fonts, substitutions }
}

function setTextMetrics(target, metrics, font) {
  target.fontName = font
  target.fontSize = metrics.fontSize
  target.lineHeight = { unit: "PERCENT", value: metrics.lineHeight * 100 }
  target.letterSpacing = { unit: "PERCENT", value: metrics.letterSpacing * 100 }
}

export async function importDesign(api, raw) {
  const spec = designToFigma(parseDesignJson(raw))
  const page = api.currentPage
  const { fonts, substitutions } = await chooseFonts(api, spec.typography)
  const previousSelection = page.selection
  const resources = []
  const track = (item) => {
    resources.push(item)
    return item
  }
  const components = new Map()
  const variables = new Map()
  const styles = new Map()
  let componentShelf

  function paint(role) {
    return api.variables.setBoundVariableForPaint({
      type: "SOLID", color: rgb(spec.tokens[role]),
    }, "color", variables.get(role))
  }

  function place(parent, node, item) {
    parent.appendChild(node)
    const sizing = item.fixedWidth || item.limit ? "FIXED" : item.width === "hug" ? "HUG" : "FILL"
    if (item.fixedWidth || item.limit) node.resize(item.fixedWidth ?? item.limit, node.height)
    if (parent.layoutMode && parent.layoutMode !== "NONE") node.layoutSizingHorizontal = sizing
  }

  function configureFrame(node, item) {
    node.name = item.name
    node.layoutMode = item.direction
    node.primaryAxisSizingMode = "AUTO"
    node.counterAxisSizingMode = item.width === "hug" ? "AUTO" : "FIXED"
    if (item.direction === "HORIZONTAL") {
      node.primaryAxisSizingMode = item.width === "hug" ? "AUTO" : "FIXED"
      node.counterAxisSizingMode = "AUTO"
    }
    const [vertical, horizontal] = item.padding
    node.paddingTop = node.paddingBottom = vertical
    node.paddingLeft = node.paddingRight = horizontal
    node.itemSpacing = item.gap
    node.primaryAxisAlignItems = item.center ? "CENTER" : item.spacing ?? "MIN"
    node.counterAxisAlignItems = item.center || item.direction === "HORIZONTAL" ? "CENTER" : "MIN"
    node.clipsContent = false
    node.fills = item.fill ? [paint(item.fill)] : []
    if (item.stroke) {
      node.strokes = [paint(item.stroke)]
      node.strokeAlign = "INSIDE"
    }
    if (item.radius) node.cornerRadius = item.radius
    if (item.minHeight) node.minHeight = item.minHeight
    if (item.height) {
      node.resize(item.fixedWidth ?? node.width, item.height)
      node.layoutSizingVertical = "FIXED"
    }
  }

  async function build(parent, item, componentRoot = false) {
    if (item.kind === "text") {
      const node = track(api.createText())
      const role = item.type === "body" ? "body" : "heading"
      setTextMetrics(node, item.metrics, fonts[role])
      node.characters = item.value
      await node.setTextStyleIdAsync(styles.get(item.type).id)
      node.name = item.name
      node.fills = [paint(item.ink)]
      node.textAutoResize = item.width === "hug" ? "WIDTH_AND_HEIGHT" : "HEIGHT"
      place(parent, node, item)
      return node
    }

    if (item.component && !componentRoot) {
      // The same component shape accepts different labels and text as overrides.
      const key = componentSignature(item)
      let master = components.get(key)
      if (!master) {
        master = await build(componentShelf, { ...item, name: item.component, fixedWidth: item.width === "hug" ? undefined : item.fixedWidth ?? 300 }, true)
        components.set(key, master)
      }
      const instance = track(master.createInstance())
      instance.name = item.name
      place(parent, instance, item)
      applyTextOverrides(instance, item)
      return instance
    }

    const node = track(componentRoot ? api.createComponent() : api.createFrame())
    configureFrame(node, item)
    place(parent, node, item)
    for (const child of item.children) await build(node, child)
    return node
  }

  try {
    const collection = track(api.variables.createVariableCollection("Color Scheme Generator / " + spec.title))
    for (const [name, hex] of Object.entries(spec.tokens)) {
      const variable = track(api.variables.createVariable(name, collection, "COLOR"))
      variable.setValueForMode(collection.defaultModeId, rgb(hex))
      variables.set(name, variable)
    }

    for (const [type, metrics] of Object.entries(collectMetrics(spec.root))) {
      const style = track(api.createTextStyle())
      const label = type === "body" ? "Body" : "Heading / " + type[0].toUpperCase() + type.slice(1)
      style.name = "Color Scheme Generator / " + spec.title + " / " + label
      setTextMetrics(style, metrics, fonts[type === "body" ? "body" : "heading"])
      styles.set(type, style)
    }

    componentShelf = track(api.createFrame())
    configureFrame(componentShelf, {
      name: spec.title + " · Components", direction: "VERTICAL", padding: [24, 24], width: "hug", gap: 20,
      fill: "background",
    })

    const root = await build(page, spec.root)
    root.x = Math.round(api.viewport.center.x - spec.width / 2)
    root.y = Math.round(api.viewport.center.y - root.height / 2)
    componentShelf.x = root.x + spec.width + 48
    componentShelf.y = root.y
    page.selection = [root]
    api.viewport.scrollAndZoomIntoView([root])
    api.commitUndo()
    return { name: root.name, substitutions }
  } catch (error) {
    for (const item of resources.reverse()) {
      if (!item.removed) item.remove()
    }
    page.selection = previousSelection
    throw error
  }
}

function collectMetrics(item, metrics = {}) {
  if (item.kind === "text") metrics[item.type] = item.metrics
  else item.children.forEach((child) => collectMetrics(child, metrics))
  return metrics
}

function componentSignature(item) {
  const shape = (node) => node.kind === "text" ? [node.type, node.ink] : [
    node.component, node.direction, node.fill, node.stroke, node.height, node.radius,
    node.children.map((child) => [child.fixedWidth, shape(child)]),
  ]
  return JSON.stringify(shape(item))
}

function applyTextOverrides(node, item) {
  if (item.kind === "text") {
    if (node.characters !== item.value) node.characters = item.value
  } else {
    item.children.forEach((child, index) => applyTextOverrides(node.children[index], child))
  }
}

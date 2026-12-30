import { fontCandidates, designToFigma } from "./model.js"
import { applyFramePaints, createArtwork, rgb } from "./paints.js"
import { parseDesignJson } from "../src/design/contract.js"

/** @param {PluginAPI} api */
async function chooseFonts(api, typography) {
  const available = (await api.listAvailableFontsAsync()).map(({ fontName }) => fontName)
  const fonts = {}
  const substitutions = []
  for (const [role, settings] of Object.entries(typography)) {
    for (const { font, substitution } of fontCandidates(settings, available)) {
      try {
        await api.loadFontAsync(font)
        fonts[role] = font
        if (substitution) substitutions.push(role + " · " + substitution)
        break
      } catch {
        // Listed fonts are not always available to load.
      }
    }
    if (!fonts[role]) throw new Error("Figma could not load a font for " + role + ".")
  }
  return { fonts, substitutions }
}

/** @param {TextNode | TextStyle} target */
function setTextMetrics(target, metrics, font) {
  target.fontName = font
  target.fontSize = metrics.fontSize
  target.lineHeight = { unit: "PERCENT", value: metrics.lineHeight * 100 }
  target.letterSpacing = { unit: "PERCENT", value: metrics.letterSpacing * 100 }
}

/** @param {PluginAPI} api */
function createVariables(api, spec, track, substitutions) {
  const result = new Map()
  const collection = track(api.variables.createVariableCollection("Color Scheme Generator / " + spec.title))
  const selected = collection.defaultModeId
  const label = mode => mode === "light" ? "Light" : "Dark"
  const other = spec.mode === "light" ? "dark" : "light"
  collection.renameMode(selected, label(spec.mode))
  let alternate
  try {
    alternate = collection.addMode(label(other))
  } catch {
    // Adding a second mode is optional. Preserve both palettes even if the
    // editor reports a translated or plan-specific mode limit.
    substitutions.push(`Created one mode. ${label(other)} colors are listed in a separate group.`)
  }
  function variable(name, type, value, otherValue = value) {
    const item = track(api.variables.createVariable(name, collection, type))
    item.setValueForMode(selected, value)
    if (alternate) item.setValueForMode(alternate, otherValue)
    result.set(name, item)
  }
  for (const [name, hex] of Object.entries(spec.themes[spec.mode])) {
    const otherHex = spec.themes[other][name]
    variable(name, "COLOR", rgb(hex), rgb(otherHex))
    if (!alternate && otherHex !== hex) variable(label(other) + "/" + name, "COLOR", rgb(otherHex))
  }
  for (const group of ["spacing", "radius"]) {
    for (const [name, size] of Object.entries(spec[group])) variable(group + "/" + name, "FLOAT", size)
  }
  return result
}

// Skip text content but include layout, artwork and paint choices. Only like
// components can share a master with different strings as instance overrides.
function componentSignature(item) {
  const shape = node => node.kind === "text" ? [node.type, node.ink, node.width] : [
    node.component, node.direction, node.fill, node.stroke, node.height, node.radius, node.asset,
    node.padding, node.gap, node.gradient, node.shadow, node.width,
    node.children?.map(child => [child.fixedWidth, shape(child)]),
  ]
  return JSON.stringify(shape(item))
}

function applyTextOverrides(node, item) {
  if (item.kind === "text") {
    if (node.characters !== item.value) node.characters = item.value
  } else if (item.children) {
    item.children.forEach((child, index) => applyTextOverrides(node.children[index], child))
  }
}

// Leave existing layers in place. A second import often starts with the
// viewport centered directly over the previous frame and component shelf.
function positionImport(page, center, root, shelf) {
  const gap = 48
  const width = root.width + gap + shelf.width
  const height = Math.max(root.height, shelf.height)
  const y = Math.round(center.y - root.height / 2)
  let x = Math.round(center.x - root.width / 2)
  const occupied = page.children.filter(node => node.id !== root.id && node.id !== shelf.id)
    .map(node => node.absoluteBoundingBox)
    .filter(box => box && box.y < y + height + gap && box.y + box.height + gap > y)
    .sort((a, b) => a.x - b.x)
  for (const box of occupied) {
    if (box.x >= x + width + gap) break
    x = Math.max(x, Math.ceil(box.x + box.width + gap))
  }
  root.x = x
  root.y = y
  shelf.x = x + root.width + gap
  shelf.y = y
}

/** @param {PluginAPI} api */
export async function importDesign(api, raw, images = {}) {
  const spec = designToFigma(parseDesignJson(raw))
  const page = api.currentPage
  const { fonts, substitutions } = await chooseFonts(api, spec.typography)
  const previousSelection = page.selection
  const resources = []
  /** @template T @param {T} item @returns {T} */
  const track = item => {
    resources.push(item)
    return item
  }
  const components = new Map()
  const styles = new Map()
  let componentShelf
  let variables

  function paint(role, source = {}) {
    return api.variables.setBoundVariableForPaint({
      ...source, type: "SOLID", color: rgb(spec.themes[spec.mode][role]),
    }, "color", variables.get(role))
  }

  function place(parent, node, item) {
    parent.appendChild(node)
    if (item.fixedWidth) {
      node.resize(item.fixedWidth, node.height)
      // A width resize can fix both axes. Leave room for wrapped text.
      if (item.kind === "frame" && !item.height) node.layoutSizingVertical = "HUG"
    }
    if (parent.layoutMode && parent.layoutMode !== "NONE") {
      node.layoutSizingHorizontal = item.fixedWidth ? "FIXED" : item.width === "hug" ? "HUG" : "FILL"
    }
  }

  /** @param {FrameNode | ComponentNode} node */
  function configureFrame(node, item) {
    node.name = item.name
    const row = item.direction === "HORIZONTAL"
    node.layoutMode = item.direction
    const horizontal = item.width === "hug" ? "AUTO" : "FIXED"
    const vertical = item.height ? "FIXED" : "AUTO"
    node.primaryAxisSizingMode = row ? horizontal : vertical
    node.counterAxisSizingMode = row ? vertical : horizontal
    const [y, x] = item.padding
    node.paddingTop = node.paddingBottom = y
    node.paddingLeft = node.paddingRight = x
    node.itemSpacing = item.gap
    node.primaryAxisAlignItems = item.center ? "CENTER" : "MIN"
    node.counterAxisAlignItems = item.align ?? (item.center || row ? "CENTER" : "MIN")
    node.clipsContent = false
    applyFramePaints(node, item, spec, paint)
    if (item.radius !== undefined) node.cornerRadius = item.radius
    if (item.minHeight) node.minHeight = item.minHeight
    if (item.height) node.resize(item.fixedWidth ?? node.width, item.height)
    if (item.radiusRole) node.setBoundVariable("cornerRadius", variables.get("radius/" + item.radiusRole))
    if (item.paddingRole) {
      const variable = variables.get("spacing/" + item.paddingRole)
      node.setBoundVariable("paddingLeft", variable)
      node.setBoundVariable("paddingRight", variable)
      node.setBoundVariable("paddingTop", variable)
      node.setBoundVariable("paddingBottom", variable)
    }
  }

  async function getMaster(item) {
    const key = componentSignature(item)
    if (!components.has(key)) {
      const fixedWidth = item.width === "hug" ? undefined : item.fixedWidth ?? 320
      const master = await build(componentShelf, { ...item, name: item.component, fixedWidth }, true)
      components.set(key, master)
    }
    return components.get(key)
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
    if (item.kind === "vector" || item.kind === "image") {
      const node = createArtwork(api, item, paint, images, track)
      place(parent, node, item)
      return node
    }
    if (item.component && !componentRoot) {
      const master = await getMaster(item)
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
    variables = createVariables(api, spec, track, substitutions)
    for (const [type, metrics] of Object.entries(spec.metrics)) {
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
    for (const item of spec.library) await getMaster(item)
    const root = await build(page, spec.root)
    positionImport(page, api.viewport.center, root, componentShelf)
    page.selection = [root]
    api.viewport.scrollAndZoomIntoView([root])
    api.commitUndo()
    return { name: root.name, substitutions }
  } catch (error) {
    // A failing removal should not prevent cleanup of the other resources.
    let incomplete = false
    for (const item of resources.reverse()) {
      try {
        if (!item.removed) item.remove()
      } catch {
        incomplete = true
      }
    }
    page.selection = previousSelection
    if (incomplete) throw new Error(error.message + " Undo the import to remove any remaining resources.", { cause: error })
    throw error
  }
}

export function mockFigma({ fail, oneMode } = {}) {
  const resources = []
  const calls = []
  const loaded = []
  let serial = 0
  function create(type, name, parent, tracked = true) {
    const item = {
      type, name, id: String(++serial), children: [], width: 100, height: 100, bound: {},
      get absoluteBoundingBox() {
        return { x: this.x ?? 0, y: this.y ?? 0, width: this.width, height: this.height }
      },
      appendChild(child) {
        if (child.parent) child.parent.children = child.parent.children.filter(entry => entry !== child)
        this.children.push(child)
        child.parent = this
      },
      resize(width, height) {
        if (!(width > 0 && height > 0)) throw new Error("Invalid size")
        Object.assign(this, { width, height })
      },
      remove() {
        this.removed = true
        if (this.parent) this.parent.children = this.parent.children.filter(entry => entry !== this)
      },
      setBoundVariable(field, variable) {
        if (variable.kind !== "FLOAT") throw new Error("Expected a numeric variable")
        this.bound[field] = variable
      },
      setValueForMode(mode, color) {
        if (fail === "variable") throw new Error("Variable unavailable")
        this.bound[mode] = color
      },
      async setTextStyleIdAsync(id) {
        if (!loaded.includes(this.fontName)) throw new Error("Font was not loaded")
        if (fail === "text") throw new Error("Failed to set text style")
        this.textStyleId = id
      },
      createInstance() {
        function clone(source, root) {
          const copy = create(root ? "INSTANCE" : source.type, source.name, null, root)
          for (const key of ["characters", "fills", "strokes", "fontName", "textStyleId", "master",
            "effects", "layoutMode", "bound", "cornerRadius"]) copy[key] = source[key]
          source.children.forEach(child => copy.appendChild(clone(child, false)))
          return copy
        }
        const instance = clone(this, true)
        instance.master = this
        return instance
      },
    }
    if (tracked) resources.push(item)
    parent?.appendChild(item)
    return item
  }
  const page = create("PAGE", "Existing page")
  const existing = create("FRAME", "Existing design", page)
  page.selection = [existing]
  const api = {
    currentPage: page, ui: { postMessage: result => calls.push(result) },
    showUI: html => { api.html = html },
    viewport: { center: { x: 0, y: 0 }, scrollAndZoomIntoView: () => {
      if (fail === "zoom") throw new Error("Viewport error")
      calls.push("zoom")
    } },
    createFrame: () => create("FRAME", "", page),
    createText: () => create("TEXT", "", page),
    createComponent: () => create("COMPONENT", "", page),
    createTextStyle: () => create("TEXT_STYLE", ""),
    createNodeFromSvg: svg => {
      if (fail === "art") throw new Error("Bad SVG")
      if (/var\(--|script|onload=|javascript:/.test(svg)) throw new Error("Unsafe artwork")
      const root = create("FRAME", "SVG", page)
      const shape = create("VECTOR", "Vector", root, false)
      shape.fills = [{ type: "SOLID", color: { r: 18 / 255, g: 0, b: 3 / 255 } }]
      return root
    },
    createRectangle: () => create("RECTANGLE", "", page),
    createImage: bytes => {
      if (bytes[0] !== 137) throw new Error("Expected PNG")
      return { hash: "local-upload" }
    },
    listAvailableFontsAsync: async () => ["DM Sans", "Inter"].map(family => ({ fontName: { family, style: "Regular" } })),
    async loadFontAsync(font) {
      if (fail === "font" || font.family === "DM Sans") throw new Error("Font unavailable")
      loaded.push(font)
    },
    variables: {
      createVariableCollection: name => Object.assign(create("COLLECTION", name), {
        defaultModeId: "first",
        renameMode(key, name) { this.bound[key] = name },
        addMode(name) {
          if (oneMode) throw new Error("Cannot add another mode")
          this.bound.second = name
          return "second"
        },
      }),
      createVariable: (name, collection, kind) => Object.assign(create("VARIABLE", name), { kind }),
      setBoundVariableForPaint(paint, field, variable) {
        if (variable.kind !== "COLOR" || field !== "color") throw new Error("Invalid paint")
        return { ...paint, alias: variable.name }
      },
    },
    commitUndo: () => calls.push("undo"),
  }
  return { api, page, existing, resources, calls }
}

// The preview and website exporter use the same template tree.
const node = (tag, name, children = [], props = {}) => ({ tag, name, children, ...props })
const text = (tag, value, type = "body", ink = "text") => node(tag, value, [], { text: value, type, ink })
const stack = (tag, name, children, props) => node(tag, name, children, { layout: "stack", ...props })
const row = (tag, name, children, props) => node(tag, name, children, { layout: "row", ...props })
const grid = (name, cards) => node("div", name, cards, { layout: "grid" })
const section = (title, id, children) => stack("section", title, [text("h2", title, "section"), ...children], { attrs: { id } })

function action(tag, label, attrs, filled) {
  return node(tag, label, [], {
    text: label, type: "body", attrs, ink: filled ? "accent-foreground" : "text",
    ...(filled && { layout: "button", fill: "accent", component: "Button" }),
  })
}

const link = (label, href, filled = false) => action("a", label, { href }, filled)
const button = (label, attrs = { type: "button" }) => action("button", label, attrs, true)
const panel = (name, children, component = "Card") => stack("article", name, children, {
  layout: "panel", fill: "surface", stroke: "border", component,
})
const hero = (title, intro, actions = [], eyebrow) => stack("section", "Introduction", [
  stack("div", "Introduction text", [
    ...(eyebrow ? [{ ...text("p", eyebrow), layout: "eyebrow" }] : []),
    { ...text("h1", title, "hero"), edit: "heading" },
    { ...text("p", intro), edit: "description" },
    ...actions.map((action, index) => index === 0 ? { ...action, edit: "buttonLabel" } : action),
  ], { layout: "hero-copy" }),
  node("figure", "Hero image", [], { asset: "hero" }),
], { layout: "hero", attrs: { id: "top" } })

function page(title, links, sections, footer, { logo = "none", image = "none" } = {}) {
  const bar = { layout: "bar", fill: "surface", stroke: "border" }
  const tree = [
    row("header", "Site header", [
      node("a", title, [
        node("span", "Logo", [], { asset: "logo" }),
        { ...text("span", title), edit: "siteName" },
      ], { layout: "wordmark", attrs: { href: "#top" } }),
      row("nav", "Main navigation", links.map(([label, id]) => link(label, "#" + id)), { attrs: { "aria-label": "Main navigation" } }),
    ], bar),
    stack("main", "Main content", sections, { layout: "content", attrs: { id: "main", tabindex: "-1" } }),
    row("footer", "Site footer", [
      { ...text("p", footer, "body", "muted"), edit: "footer" }, link("Back to top", "#top"),
    ], bar),
  ]

  // Keep the editor's hints and the exported copy tied to the same nodes.
  const defaults = {}
  let sectionNumber = 0
  function collect(item) {
    if (item.tag === "h2") item.edit = "section" + ++sectionNumber
    if (item.edit) defaults[item.edit] = item.text
    item.children.forEach(collect)
  }
  tree.forEach(collect)
  return { title, tree, defaults, logo, image }
}

function field(label, id, tag, children, attrs) {
  return stack("div", label + " field", [
    { ...text("label", label), attrs: { for: id } },
    node(tag, label, children, {
      layout: "control", fill: "background", ink: "text", stroke: "border",
      component: tag === "select" ? "Select" : "Input", attrs: { ...attrs, id },
    }),
  ], { layout: "field" })
}

const select = (label, id, options) => field(label, id, "select", options.map((value) => node("option", value, [], { text: value })))
const input = (label, id, attrs) => field(label, id, "input", [], attrs)
const cards = (name, entries) => grid(name, entries.map(([title, copy]) => panel(title, [text("h3", title, "card"), text("p", copy)])))

export { button, cards, grid, hero, input, link, node, page, panel, row, section, select, stack, text }

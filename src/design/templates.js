// Version 1 trees are shared by the HTML and Figma renderers.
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
const hero = (title, intro, actions = []) => stack("section", "Introduction", [
  text("h1", title, "hero"), text("p", intro), ...actions,
], { layout: "hero", attrs: { id: "top" } })

function page(brand, links, sections, footerText) {
  const bar = { layout: "bar", fill: "surface", stroke: "border" }
  return [
    row("header", "Site header", [
      link(brand, "#top"),
      row("nav", "Main navigation", links.map(([label, id]) => link(label, "#" + id)), { attrs: { "aria-label": "Main navigation" } }),
    ], bar),
    stack("main", "Main content", sections, { layout: "content", attrs: { id: "main", tabindex: "-1" } }),
    row("footer", "Site footer", [text("p", footerText, "body", "muted"), link("Back to top", "#top")], bar),
  ]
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

const saas = page("Canopy", [["Features", "features"], ["Early access", "signup"]], [
  hero("Make room for better work.", "Canopy gives small teams one place to plan projects, share decisions, and see what comes next.", [link("Explore features", "#features", true)]),
  section("Built for small teams", "features", [cards("Features", [
    ["Plan the week", "Keep your milestones and handoffs visible on one board."],
    ["Keep decisions close", "Give each decision a home alongside the work it affects."],
    ["Share progress", "Send a short project update that anyone can read."],
  ])]),
  section("Try the signup form", "signup", [
    stack("form", "Sample signup", [
      text("p", "Sample only. Your address stays on this page."),
      input("Email address", "signup-email", { type: "email", placeholder: "you@example.com", autocomplete: "off" }),
      button("Sign up (sample)", { type: "submit", disabled: "" }),
    ], { layout: "panel", fill: "surface", stroke: "border" }),
  ]),
], "Canopy · Project planning")

const portfolio = page("Avery Lin", [["Work", "work"], ["Experience", "experience"], ["Contact", "contact"]], [
  hero("I build tools for curious people.", "I’m Avery, a frontend developer who works on accessible interfaces and civic data.", [link("See selected work", "#work", true)]),
  section("Selected work", "work", [cards("Projects", [
    ["Branch Library", "A catalog that helps readers find their next book by shelf and neighborhood."],
    ["Open Trail", "An offline field guide for city walks, with accessible route notes."],
    ["Daymark", "A small dashboard for keeping track of volunteer shifts."],
  ])]),
  section("Experience", "experience", [text("p", "Design systems, browser performance, and data visualization. I work with React, TypeScript, and CSS.")]),
  section("Contact", "contact", [link("Email Avery", "mailto:avery@example.com")]),
], "Avery Lin · Developer portfolio")

const routes = [["North route", "8", "Ready"], ["Market route", "12", "In transit"], ["Harbor route", "4", "Scheduled"]]
const dashboard = page("Switchyard", [["Overview", "top"], ["Dispatches", "dispatches"]], [
  hero("Dispatch overview", "A sample workspace for coordinating local deliveries."),
  section("This week", "metrics", [grid("Metrics", [
    ["Scheduled", "24"], ["On the road", "12"], ["Delivered", "38"],
  ].map(([label, value]) => panel(label, [text("h3", label, "card"), text("p", value, "section")], "Metric card")))]),
  section("Dispatches", "dispatches", [
    row("div", "Sample filters", [
      select("Status (sample)", "dispatch-status", ["All statuses", "Ready", "In transit", "Scheduled"]),
      input("Search routes (sample)", "dispatch-query", { type: "search", placeholder: "Route name" }),
    ]),
    node("div", "Scrollable table", [
      node("table", "Local routes", [
        text("caption", "Sample dispatch data"),
        node("thead", "Column headers", [row("tr", "Headers", ["Route", "Stops", "Status"].map((label) => ({
          ...text("th", label), attrs: { scope: "col" },
        })), { layout: "table-row", fill: "surface" })]),
        node("tbody", "Dispatch rows", routes.map((cells) => row("tr", cells[0], cells.map((cell) => text("td", cell)), { layout: "table-row" }))),
      ], { layout: "table" }),
    ], { layout: "table-wrap" }),
  ]),
], "Switchyard · Dispatch workspace")

const storefront = page("Paper Route", [["Collection", "collection"], ["About", "about"]], [
  hero("Paper goods for everyday use.", "Notebooks, desk pads, and printed cards from a small stationery collection.", [link("Browse the collection", "#collection", true)]),
  section("The desk collection", "collection", [
    select("Category (sample)", "collection-category", ["All paper goods", "Notebooks", "Desk pads", "Cards"]),
    grid("Products", [
      ["Field notebook", "$14", "notebook"], ["Weekly desk pad", "$18", "deskpad"], ["Correspondence set", "$22", "cards"],
    ].map(([title, price, shape]) => panel(title, [
      node("div", title + " artwork", [
        node("div", "Paper artwork", [], { layout: "paper-" + shape, fill: "accent", stroke: "border" }),
      ], { layout: "artwork", fill: "background", attrs: { "aria-hidden": "true" } }),
      text("h3", title, "card"), text("p", price), button("Add to bag (sample)"),
    ], "Product card"))),
  ]),
  section("About Paper Route", "about", [text("p", "This sample shop shows a stationery collection. Category controls and bag actions are for demonstration.")]),
], "Paper Route · Stationery")

const restaurant = page("Juniper Kitchen", [["Menu", "menu"], ["Visit", "visit"]], [
  hero("Seasonal plates, slow evenings.", "Juniper Kitchen serves a short menu built around what local growers bring in each week.", [link("See the menu", "#menu", true)]),
  section("This week’s menu", "menu", [cards("Dishes", [
    ["Charred greens", "Market greens with toasted seeds and a bright lemon dressing."],
    ["Slow-roasted squash", "Squash with brown butter, sage, and a spoon of soft cheese."],
    ["Plum tart", "A thin pastry with roasted plums and a scoop of cream."],
  ])]),
  section("Visit us", "visit", [
    text("p", "Open Wednesday to Sunday, 5 pm to 10 pm. Walk-ins are always welcome at the bar."),
    select("Party size (sample)", "visit-party", ["2 guests", "4 guests", "6 guests"]),
    button("Check a table (sample)"),
  ]),
], "Juniper Kitchen · Neighborhood restaurant")

const event = page("Field Day Forum", [["Schedule", "schedule"], ["Register", "register"]], [
  hero("A one-day forum on open neighborhood data.", "Join organizers, researchers, and residents for talks and workshops about the data that shapes local streets.", [link("View the schedule", "#schedule", true)]),
  section("Schedule", "schedule", [cards("Sessions", [
    ["9:30 · Opening talk", "Why shared street data matters, and who gets to use it."],
    ["11:00 · Mapping workshop", "Turn a public spreadsheet into a simple neighborhood map."],
    ["14:00 · Resident panel", "Neighbors share how they use local data in their own projects."],
  ])]),
  section("Register", "register", [
    stack("form", "Sample registration", [
      text("p", "Sample only. Your details stay on this page."),
      input("Your email", "register-email", { type: "email", placeholder: "you@example.com", autocomplete: "off" }),
      button("Save my seat (sample)", { type: "submit", disabled: "" }),
    ], { layout: "panel", fill: "surface", stroke: "border" }),
  ]),
], "Field Day Forum · Community event")

export const TEMPLATE_MODELS = {
  saas: { title: "Canopy", tree: saas },
  portfolio: { title: "Avery Lin", tree: portfolio },
  dashboard: { title: "Switchyard", tree: dashboard },
  storefront: { title: "Paper Route", tree: storefront },
  restaurant: { title: "Juniper Kitchen", tree: restaurant },
  event: { title: "Field Day Forum", tree: event },
}

export const LAYOUT = {
  maxWidth: 1160, mobile: 640, tablet: 900, gutter: 32, mobileGutter: 16,
  sectionGap: 40, mobileSectionGap: 28, stackGap: 12, rowGap: 16, panelPadding: 20, radius: 10,
}

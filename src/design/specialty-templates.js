import { button, cards, grid, hero, link, node, page, panel, row, section, select, stack, text } from "./template-parts.js"

const lead = (eyebrow, title, intro, label, target) => hero(title, intro, [link(label, "#" + target, true)], eyebrow)
const art = image => node("figure", image, [], { asset: image })
const label = value => ({ ...text("p", value), layout: "eyebrow" })
const detail = (title, copy) => stack("details", title, [text("summary", title), text("p", copy)], { layout: "detail" })
const list = entries => node("ul", "Details", entries.map(item => text("li", item)), { layout: "list" })
const line = (name, copy, value) => row("div", name, [
  stack("div", name, [text("h3", name, "card"), text("p", copy)]),
  text("strong", value),
], { layout: "line" })

const cafe = page("Olive & Rye", [["Menu", "menu"], ["Visit", "visit"]], [
  lead("All-day café  /  Portland, OR", "Coffee first. Stay for lunch.",
    "We bake our bread at dawn, roast in small batches and serve breakfast until the last egg is gone.",
    "See the menu", "menu"),
  section("From the kitchen", "menu", [
    panel("Today's menu", [
      line("Rye toast", "Whipped ricotta, poached pear and toasted hazelnuts", "$9"),
      line("Market eggs", "Soft scramble, spring greens and sourdough", "$14"),
      line("Maple cortado", "Double espresso, maple syrup and warm oat milk", "$5"),
    ]),
  ]),
  section("Pull up a chair", "visit", [
    text("p", "48 Juniper Lane · Open Tuesday through Sunday, 7 am to 4 pm"),
    detail("Groups and reservations", "We keep our window seats open for walk-ins. For groups of six or more, ask about the courtyard table."),
  ]),
], "Olive & Rye · Bakery and café", { logo: "bloom", image: "coffee" })

const realEstate = page("Stillwell", [["Listings", "listings"], ["Open houses", "visits"]], [
  lead("Residential  /  The Pacific Northwest", "A home with a point of view.",
    "Explore homes selected for their architecture, light and connection to the landscape.",
    "Browse listings", "listings"),
  section("Featured homes", "listings", [
    grid("Listings", [
      ["house", "18 Alder Road", "3 beds · 2 baths · 1,940 sq ft", "$745,000"],
      ["study", "The Foundry, 4B", "2 beds · 1 bath · 980 sq ft", "$465,000"],
      ["lake", "6 Cedar Point", "4 beds · 3 baths · 2,420 sq ft", "$980,000"],
    ].map(([image, name, specs, price]) => panel(name, [
      art(image), text("h3", name, "card"), text("p", specs), text("strong", price, "card"),
    ]))),
  ]),
  section("Weekend open houses", "visits", [
    line("Saturday", "18 Alder Road · North Garden", "10 am – noon"),
    line("Sunday", "The Foundry · Arts District", "2 – 4 pm"),
  ]),
], "Stillwell · Residential real estate", { logo: "tiles", image: "house" })

const travel = page("Northmere", [["Rooms", "rooms"], ["Local guide", "guide"]], [
  lead("Lake Sora  /  46° north", "Wake up on the water.",
    "Six quiet cabins, pine trails from your doorstep and a breakfast basket delivered each morning.",
    "Find a cabin", "rooms"),
  section("Choose your stay", "rooms", [
    row("div", "Stay preferences", [
      select("Guests (sample)", "guests", ["2 guests", "1 guest", "3 guests", "4 guests"]),
      select("Nights (sample)", "nights", ["2 nights", "3 nights", "4 nights", "A week"]),
    ]),
    panel("Rooms", [
      line("The Lookout", "King bed · Private deck · Sleeps two", "$165 / night"),
      line("Lakeside cabin", "Two bedrooms · Wood stove · Sleeps four", "$240 / night"),
    ]),
  ]),
  section("A day at Northmere", "guide", [
    detail("Morning on the lake", "Collect a paddle at the boathouse and follow the reeds around the eastern shore."),
    detail("Sunset at Pine Ridge", "Walk the marked path behind the cabins for a view across both valleys."),
  ]),
], "Northmere · Lakeside cabins", { logo: "peak", image: "lake" })

const fashion = page("Maison Nola", [["Collection", "collection"], ["Care", "care"]], [
  lead("Objects  /  Edition 04", "The everyday collection.",
    "Three shapes, cut from a single hide and finished by hand in our Lisbon studio.",
    "Explore the edit", "collection"),
  section("Selected pieces", "collection", [
    grid("Collection", [
      ["01", "The day tote", "Soft grain · Wide handles", "€240"],
      ["02", "The crossbody", "Smooth calfskin · Adjustable strap", "€185"],
      ["03", "The fold", "Suede lining · Brass clasp", "€120"],
    ].map(([number, title, material, price]) => panel(title, [
      label("Nº " + number), text("h3", title, "card"), text("p", material), text("strong", price),
    ]))),
  ]),
  section("From the atelier", "care", [
    detail("Caring for your piece", "Brush off dust with a soft cloth and store the bag upright in its cotton sleeve."),
    detail("Repair service", "Our studio replaces worn handles and refinishes edges on every edition."),
  ]),
], "Maison Nola · Lisbon", { logo: "monogram", image: "bag" })

const mobileApp = page("Stride", [["Features", "features"], ["FAQ", "faq"]], [
  lead("For iOS and Android", "One walk at a time.",
    "Set a daily goal, log a route and watch small steps add up across your week.",
    "See how it works", "features"),
  section("Your week in motion", "features", [
    cards("App features", [
      ["01   Set your pace", "Choose a distance that fits your day and adjust it as you go."],
      ["02   Track a walk", "See your route and distance at a glance, even when you’re offline."],
      ["03   Look back", "Compare your weekly totals and revisit your favorite routes."],
    ]),
  ]),
  section("Common questions", "faq", [
    detail("Can I walk without a watch?", "Yes. The app uses the motion sensor on your phone."),
    detail("Can I share a route?", "Open a saved walk and choose Share to send a map to a friend."),
  ]),
], "Stride · Walking companion", { logo: "peak", image: "phone" })

const social = page("Commonroom", [["Following", "following"], ["Groups", "groups"]], [
  lead("Community  /  Today", "Your neighborhood feed.",
    "Photos, questions and meetups from the people you follow.", "Find a group", "groups"),
  section("Following", "following", [
    panel("Post by Remy", [
      label("Photography · 18 min ago"), text("h3", "Remy Chen", "card"),
      text("p", "Caught the first light at the lake. Who’s up for a sunrise photo walk on Sunday?"),
      art("lake"), detail("2 replies", "Jules · Count me in!   /   Mina · I’ll bring coffee."),
    ]),
    panel("Post by Jules", [
      label("Book club · 1 hr ago"), text("h3", "Jules Park", "card"),
      text("p", "The library saved us the room upstairs for our next reading circle. Bring a short story you love."),
      detail("1 reply", "Remy · I have just the story."),
    ]),
  ]),
  section("Groups near you", "groups", [
    panel("Suggested groups", [
      line("Field Notes", "Photography", "124 members"),
      line("Open Book", "Reading circle", "62 members"),
      line("Potluck", "Home cooking", "87 members"),
    ]),
  ]),
], "Commonroom · Community", { logo: "bloom" })

const banking = page("Harbor", [["Accounts", "accounts"], ["Activity", "activity"]], [
  lead("Personal banking  /  Sample account", "Good morning, Alex.",
    "Here’s your account summary for the month of May.", "View activity", "activity"),
  section("Your accounts", "accounts", [
    grid("Account balances", [
      panel("Checking", [label("Checking · •• 2684"), text("p", "$4,280.30", "section"), text("p", "Available balance")]),
      panel("Savings", [label("Savings · •• 8106"), text("p", "$8,600.00", "section"), text("p", "86% of your $10,000 goal"),
        node("progress", "Savings goal", [], { attrs: { value: "86", max: "100", "aria-label": "Savings goal" } })]),
      panel("Monthly spending", [label("May spending"), text("p", "$1,310.00", "section"), text("p", "$690 left in your budget"),
        node("progress", "Monthly budget", [], { attrs: { value: "1310", max: "2000", "aria-label": "Monthly budget used" } })]),
    ]),
  ]),
  section("Recent activity", "activity", [
    panel("Transactions", [
      line("Union Market", "May 21 · Groceries", "−$48.20"),
      line("Direct deposit", "May 20 · Income", "+$2,160.00"),
      line("City Transit", "May 19 · Transport", "−$32.00"),
    ]),
  ]),
], "Harbor · Demo account", { logo: "tiles" })

const gaming = page("Driftline", [["Missions", "missions"], ["Flight log", "log"]], [
  lead("Solo exploration  /  PC & console", "Fly the last relay.",
    "Chart a route past the outer moons. Rebuild a broken signal. Bring the lost fleet home.",
    "Explore missions", "missions"),
  section("Mission select", "missions", [
    grid("Missions", [
      ["01", "Launch window", "Leave the hangar and test your thrusters above the rings."],
      ["02", "Silent orbit", "Trace a faint distress call through the debris field."],
      ["03", "Homecoming", "Light the final beacon before the star goes dark."],
    ].map(([number, title, copy]) => panel(title, [
      label("Flight " + number), text("h3", title, "card"), text("p", copy),
    ]))),
  ]),
  section("Flight log", "log", [
    detail("Update 1.3  /  Photo mode", "Pause a flight to frame a shot, change the lens and hide the cockpit."),
    detail("Update 1.2  /  New controls", "Remap the flight controls for keyboard, controller or joystick."),
  ]),
], "Driftline · Night Ferry Games", { logo: "orbit", image: "space" })

const editorial = page("Margin", [["Cover story", "story"], ["Latest", "latest"]], [
  lead("Issue 08  /  Spaces", "The quiet return of the reading room.",
    "A visit to three small libraries where furniture, light and a little silence invite us to stay.",
    "Read the story", "story"),
  section("A chair by the window", "story", [
    label("By Mira Vale · 4 min read"),
    text("p", "At nine each morning, the first visitor takes the chair by the window. A stripe of winter sun warms the oak floor. Someone turns a page."),
    text("p", "In a former print shop across town, a long table runs the length of the room. Readers sit together, each absorbed in a different world."),
  ]),
  section("More from this issue", "latest", [
    panel("Reading list", [
      line("Inside a type foundry", "Craft · Rowan Lee", "6 min"),
      line("The long way home", "City walks · Mel Cruz", "3 min"),
    ]),
  ]),
], "Margin · Independent journal", { logo: "tiles", image: "study" })

// Static examples only. No credential form, submission endpoint or editable secrets.
const sampleField = (name, value) => stack("label", name, [
  text("span", name), node("input", name, [], {
    layout: "control", fill: "background", stroke: "border", attrs: { value, disabled: "", autocomplete: "off" },
  }),
], { layout: "field" })
const auth = page("Fieldwork", [["Account", "access"], ["Help", "help"]], [
  lead("Member workspace", "Welcome back.",
    "Keep your notes, files and project updates together wherever you work.", "Go to account", "access"),
  section("Account access", "access", [
    panel("Account example", [
      node("label", "Create an account", [
        node("input", "Register", [], { attrs: { type: "checkbox", id: "register" } }),
        text("span", "Create a new account"),
      ], { layout: "switch" }),
      stack("div", "Registration", [sampleField("Full name", "Alex Morgan")], { layout: "register-only" }),
      sampleField("Email address", "alex@example.com"),
      sampleField("Password", "••••••••••••"),
      button("Sign in", { type: "button", disabled: "", "data-action": "login" }),
      button("Create account", { type: "button", disabled: "", "data-action": "register" }),
      text("p", "Sample form. Fields and submission are disabled.", "body", "muted"),
    ]),
  ]),
  section("Need help?", "help", [
    detail("How do I get an invitation?", "Ask your workspace owner to invite you from the members page."),
  ]),
], "Fieldwork · Member portal", { logo: "orbit" })

const pricing = page("Plotter", [["Plans", "plans"], ["FAQs", "faq"]], [
  lead("Plans for creative teams", "Start small. Grow together.",
    "Every plan includes unlimited drafts, client previews and a 14-day trial.", "Compare plans", "plans"),
  section("Choose a plan", "plans", [
    node("label", "Annual billing", [
      node("input", "Bill annually", [], { attrs: { type: "checkbox", id: "annual" } }),
      text("span", "Bill annually · Save 20%"),
    ], { layout: "switch" }),
    grid("Plans", [
      ["Solo", 5, ["One editor", "5 active projects", "Community support"]],
      ["Studio", 20, ["Five editors", "Unlimited projects", "Shared asset library"]],
      ["Agency", 50, ["Twenty editors", "Custom domains", "Priority support"]],
    ].map(([name, price, features]) => panel(name, [
      text("h3", name, "card"),
      row("div", "Price per month", [
        { ...text("strong", "$" + price, "section"), layout: "monthly-price" },
        { ...text("strong", "$" + Number(price) * 0.8, "section"), layout: "annual-price" },
        text("span", "per month"),
      ]),
      list(features), link("Plan details", "#faq", true),
    ]))),
  ]),
  section("Frequently asked questions", "faq", [
    detail("What happens after the trial?", "Choose a plan to keep editing or export your work before the trial ends."),
    detail("Can I switch plans?", "You can change plans from your workspace settings at any time."),
  ]),
], "Plotter · Project planning", { logo: "bloom" })

export const SPECIALTY_TEMPLATES = {
  cafe, "real-estate": realEstate, travel, fashion, "mobile-app": mobileApp, social,
  banking, gaming, editorial, auth, pricing,
}

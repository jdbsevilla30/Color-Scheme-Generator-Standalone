export const CHAT_MODES = {
  open: "Open to all guests",
  approval: "Only approved guests",
  off: "Chat off",
}
export const CHAT_ACCESS = { write: "Can chat", read: "Read only", none: "No chat" }
export const REACTIONS = { "👍": "Like", "❤️": "Love", "🎉": "Celebrate", "👀": "Looking" }
export const NAME_LIMIT = 24
export const TEXT_LIMIT = 500
export const NAME_ERRORS = {
  name: "Choose a different name. Leave out roles and guest numbers.",
  name_taken: "That name is already in use. Choose another name.",
}

export function displayName(value) {
  if (typeof value !== "string" || value.length > NAME_LIMIT) return ""
  const name = value.normalize("NFC").replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ").trim().replace(/\s+/g, " ")
  const visible = name.replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim()
  if (!visible || /^(owner|you|guest\s*#?\d+)$|\(\s*(host|guest)\s*\)$/i.test(visible)) return ""
  return name
}

export function participantLabel({ id, name }) {
  return name + (id === "owner" ? " (Host)" : " (Guest)")
}

// Anchors use a fixed list of template elements. Do not transmit selectors,
// text, form values or URLs from either preview document.
export const TARGETS = {
  heading: ["h1", "Main heading"],
  subheading: ["h2", "Section heading"],
  title: ["h3, h4", "Card heading"],
  button: [".button, button", "Button"],
  brand: [".wordmark", "Brand"],
  link: ["a:not(.button, .wordmark, .skip)", "Link"],
  image: [".hero-art", "Hero artwork"],
  illustration: [".card-art, .artwork", "Artwork"],
  text: ["p", "Text"],
  control: [".control", "Form field"],
  card: ["article", "Card"],
  table: ["table", "Table"],
  form: ["form", "Form"],
  header: ["header", "Header"],
  section: ["section", "Section"],
  footer: ["footer", "Footer"],
}

export function targetLabel({ kind, index }) {
  const label = TARGETS[kind][1]
  return ["heading", "header", "footer", "brand", "image"].includes(kind) ? label : label + " " + (index + 1)
}

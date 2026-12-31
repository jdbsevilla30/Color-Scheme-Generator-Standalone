import { CHAT_ACCESS, CHAT_MODES, displayName, participantLabel, REACTIONS, TARGETS, TEXT_LIMIT } from "../src/live/chat-protocol.js"
import { MAX_BYTES, TOKEN } from "../src/live/protocol.js"

const encoder = new TextEncoder()
const MAX_PROFILES = 100
const MAX_MESSAGES = 50

export function createChat(mode = "off", hostName = "Owner") {
  if (typeof mode !== "string" || !Object.hasOwn(CHAT_MODES, mode)) throw new Error("Invalid chat mode")
  return { mode, hostName, guests: [], nextGuest: 1, messages: [], last: 0 }
}

export function guest(chat, id) {
  return chat?.guests.find(person => person.id === id)
}

function host(chat) {
  return { id: "owner", name: chat.hostName ?? "Owner" }
}

export function guestName(chat, id, value) {
  const name = displayName(value)
  if (!name) return { error: "name" }
  const matches = other => other.id !== id && other.name?.toLowerCase() === name.toLowerCase()
  if (matches(host(chat)) || chat.guests.some(matches)) return { error: "name_taken" }
  return { name }
}

export function registerGuest(chat, id, online) {
  const existing = guest(chat, id)
  if (existing) return existing
  if (chat.guests.length >= MAX_PROFILES) {
    // Retain all explicit permissions, removals and history boundaries.
    const index = chat.guests.findIndex(person => !online.has(person.id) && !person.access && !person.since)
    if (index === -1) return null
    chat.guests.splice(index, 1)
  }
  const person = { id, number: chat.nextGuest++ }
  chat.guests.push(person)
  return person
}

function guestAccess(person, mode) {
  if (!person || person.access === "removed") return "none"
  return person.access ?? (mode === "open" ? "write" : "none")
}

export function accessFor(chat, id) {
  if (chat.mode === "off") return "none"
  return id === "owner" ? "write" : guestAccess(guest(chat, id), chat.mode)
}

function profile(person) {
  const { id, number, name } = person
  return { id, number, name: name || "Guest " + number }
}

export function chatInfo(chat, id, online) {
  const owner = id === "owner"
  const self = owner ? host(chat) : profile(guest(chat, id))
  const access = accessFor(chat, id)
  if (!owner && access === "none") {
    return { self, access, pending: chat.mode === "approval" && !guest(chat, id).access }
  }
  const people = [{ ...host(chat), online: online.has("owner") }]
  for (const person of chat.guests) {
    const connected = online.has(person.id)
    if (!owner && (!connected || accessFor(chat, person.id) === "none")) continue
    if (!connected && !person.access) continue
    people.push({ ...profile(person), online: connected, ...(owner && { access: person.access ?? "default" }) })
  }
  return { self, access, people, mode: chat.mode }
}

export function canRead(chat, id, message) {
  if (message.hostOnly && id !== "owner") return false
  return accessFor(chat, id) !== "none" && message.id > (guest(chat, id)?.since ?? 0)
}

function moderate(chat, event) {
  // Consider individual permissions even while chat is paused room-wide.
  const permitted = person => guestAccess(person, chat.mode === "off" ? chat.pausedMode : chat.mode) !== "none"
  const before = chat.guests.map(permitted)
  if (event.type === "chat_mode") {
    if (typeof event.mode !== "string" || !Object.hasOwn(CHAT_MODES, event.mode)) return { error: "invalid" }
    if (event.mode === "off" && chat.mode !== "off") chat.pausedMode = chat.mode
    chat.mode = event.mode
  } else {
    const person = guest(chat, event.id)
    if (!person || !["default", "removed", ...Object.keys(CHAT_ACCESS)].includes(event.access)) return { error: "invalid" }
    if (event.access === "default") delete person.access
    else person.access = event.access
  }
  // A participant newly admitted to chat only sees messages from now on.
  // Pausing the room keeps the permissions that were active before the pause.
  chat.guests.forEach((person, index) => {
    if (!before[index] && permitted(person)) person.since = chat.last
  })
  return { changed: "access" }
}

function clean(value, limit) {
  if (typeof value !== "string" || value.length > limit) return ""
  return value.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, character => character === "\n" ? "\n" : " ").trim()
}

function trimHistory(chat) {
  while (chat.messages.length > MAX_MESSAGES ||
         encoder.encode(JSON.stringify(chat.messages)).length > MAX_BYTES - 256) chat.messages.shift()
}

function appendMessage(chat, person, time, fields) {
  const message = {
    id: ++chat.last, author: person.id, name: person.name, number: person.number,
    time, reactions: {}, ...fields,
  }
  chat.messages.push(message)
  trimHistory(chat)
  return message
}

function post(chat, person, event, template, now) {
  const text = clean(event.text, TEXT_LIMIT)
  if (!text || typeof event.requestId !== "string" || !TOKEN.test(event.requestId)) return { error: "invalid" }
  const duplicate = chat.messages.find(message => message.author === person.id && message.requestId === event.requestId)
  if (duplicate) return canRead(chat, person.id, duplicate) ? { changed: "duplicate", message: duplicate } : { error: "invalid" }
  let target
  if (event.target !== undefined) {
    if (event.target?.template !== template) return { error: "stale_target" }
    const { kind, index } = event.target
    if (typeof kind !== "string" || !Object.hasOwn(TARGETS, kind) || !Number.isInteger(index) || index < 0 || index > 99) return { error: "invalid" }
    target = { template, kind, index }
  }
  const message = appendMessage(chat, person, now, { text, requestId: event.requestId, ...(target && { target }) })
  return { changed: "message", message }
}

// Called inside the room's serialized queue. The caller supplies the identity
// from the authenticated socket, never from a sender field in the event.
export function applyChatEvent(chat, id, event, template, now = Date.now()) {
  const owner = id === "owner"
  if (event.type === "chat_mode" || event.type === "chat_access") {
    return owner ? moderate(chat, event) : { error: "forbidden" }
  }
  const person = owner ? chat : guest(chat, id)
  const renaming = event.type === "chat_name" && !owner
  if (!person || person.access === "removed" || (!renaming && accessFor(chat, id) !== "write")) return { error: "forbidden" }
  if (event.type === "chat_typing") return { changed: "typing" }
  const recent = (person.recent ?? []).filter(time => time > now - 5000)
  if (recent.length >= 8) return { error: "throttled" }
  const result = mutate()
  if (!result.error && result.changed !== "duplicate" && result.changed !== "unchanged") person.recent = [...recent, now]
  return result

  function mutate() {
    if (renaming) {
      const { name, error } = guestName(chat, id, event.name)
      if (error) return { error }
      if (name === person.name) return { changed: "unchanged" }
      const previous = participantLabel(profile(person))
      person.name = name
      const message = appendMessage(chat, person, now, {
        kind: "rename", text: previous + " changed their name to " + participantLabel(person) + ".",
        // A preview-only guest isn't on the chat roster. Keep their name
        // out of the conversation, even after another guest reconnects.
        ...(accessFor(chat, id) === "none" && { hostOnly: true }),
      })
      return { changed: "name", message }
    }
    if (event.type === "chat_post") {
      return post(chat, owner ? host(chat) : profile(person), event, template, now)
    }
    if (event.type === "chat_react") {
      const message = chat.messages.find(item => item.id === event.messageId)
      if (!message || message.kind === "rename" || !canRead(chat, id, message) ||
          typeof event.emoji !== "string" || !Object.hasOwn(REACTIONS, event.emoji)) return { error: "invalid" }
      if (message.reactions[id] === event.emoji) delete message.reactions[id]
      else message.reactions[id] = event.emoji
      trimHistory(chat)
      return { changed: "reaction", message }
    }
    return { error: "invalid" }
  }
}

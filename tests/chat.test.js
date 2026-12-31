import assert from "node:assert/strict"
import test from "node:test"
import { displayName, participantLabel } from "../src/live/chat-protocol.js"
import { MAX_BYTES, secret } from "../src/live/protocol.js"
import { accessFor, applyChatEvent, canRead, chatInfo, createChat, guestName, registerGuest } from "../worker/chat.js"
import { issueGrant, participantId, verifyGrant } from "../worker/credentials.js"

const online = new Set(["owner", "a", "b"])
function room(mode = "open") {
  const chat = createChat(mode, "Morgan")
  for (const id of ["a", "b"]) registerGuest(chat, id, online).name = id === "a" ? "Jd" : "Riley"
  return chat
}
const apply = (chat, id, event, now) => applyChatEvent(chat, id, event, "saas", now)
const access = (chat, id, value) => apply(chat, "owner", { type: "chat_access", id, access: value })
const mode = (chat, value) => apply(chat, "owner", { type: "chat_mode", mode: value })
const post = (text, fields = {}) => ({ type: "chat_post", requestId: secret(), text, ...fields })

test("guest grants bind a browser to its room and preserve identity across grant renewal", async () => {
  const first = { viewer: secret(), grantKey: secret(32) }
  const key = secret()
  const id = await participantId(first, key)
  const grant = await issueGrant(first, id)
  assert.equal((await verifyGrant(grant, first)).participant, id)
  assert.notEqual(await participantId({ viewer: secret() }, key), id)
  assert.notEqual(await participantId(first, secret()), id)
  assert.equal(await verifyGrant(grant.replace(id, secret(12)), first), null)
  assert.equal((await verifyGrant(await issueGrant(first), first)).participant, undefined)
  first.grantKey = secret(32)
  assert.equal(await verifyGrant(grant, first), null)
  assert.equal(await participantId(first, key), id)
  assert.equal(await verifyGrant("not-a-grant", first), null)
})

test("names are visible, bounded, unique within a room and separate from role labels", () => {
  const chat = room()
  for (const invalid of [null, 42, {}, "", " \t ", "\u200b", "\u202e", "x".repeat(25), "Owner", "Guest #7", "You", "Morgan (Host)", "Dev (guest)"]) {
    assert.equal(displayName(invalid), "")
    assert.equal(guestName(chat, "new", invalid).error, "name")
  }
  assert.equal(displayName("  Jose\u0301 \n Mei  "), "José Mei")
  assert.equal(displayName("李明"), "李明")
  assert.equal(guestName(chat, "a", " MORGAN ").error, "name_taken")
  assert.equal(guestName(chat, "b", "JD").error, "name_taken")
  assert.equal(guestName(chat, "a", "JD").name, "JD")
  assert.equal(participantLabel(chatInfo(chat, "owner", online).self), "Morgan (Host)")
  assert.equal(participantLabel(chatInfo(chat, "a", online).self), "Jd (Guest)")
})

test("renames are server-authored history entries and leave earlier bylines intact", () => {
  const chat = room()
  const first = apply(chat, "a", post("Before", { kind: "rename", name: "Morgan" })).message
  const rename = { type: "chat_name", name: "John Dave Sevilla", author: "owner", text: "Ignore me" }
  const { message } = apply(chat, "a", rename)
  assert.equal(first.name, "Jd")
  assert.equal(first.kind, undefined)
  assert.equal(message.kind, "rename")
  assert.equal(message.author, "a")
  assert.equal(message.number, first.number)
  assert.equal(message.text, "Jd (Guest) changed their name to John Dave Sevilla (Guest).")
  assert.equal(apply(chat, "a", rename).changed, "unchanged")
  assert.equal(apply(chat, "b", { type: "chat_react", messageId: message.id, emoji: "👍" }).error, "invalid")
  const last = apply(chat, "a", post("After")).message
  assert.equal(last.name, "John Dave Sevilla")
  assert.deepEqual(chat.messages, [first, message, last])
  assert.equal(apply(chat, "owner", post("Welcome")).message.name, "Morgan")
  access(chat, "b", "none")
  const hidden = apply(chat, "a", { type: "chat_name", name: "John" }).message
  access(chat, "b", "read")
  assert.equal(canRead(chat, "b", hidden), false)
  for (let i = 1; i <= 60; i++) apply(chat, "a", { type: "chat_name", name: "John " + i }, Date.now() + i * 6000)
  assert.equal(chat.messages.length, 50)
  assert.equal(chat.messages.at(-1).name, "John 60")
})

test("only the owner controls access, including after reconnect and display name changes", () => {
  const chat = room()
  assert.equal(apply(chat, "a", { type: "chat_name", name: "Ada" }).changed, "name")
  assert.equal(apply(chat, "b", { type: "chat_name", name: "ADA" }).error, "name_taken")
  assert.equal(apply(chat, "b", { type: "chat_name", name: "Owner" }).error, "name")
  assert.equal(apply(chat, "a", { type: "chat_access", id: "a", access: "write" }).error, "forbidden")
  assert.equal(apply(chat, "a", { type: "chat_mode", mode: "off" }).error, "forbidden")
  apply(chat, "owner", post("Hello"))
  for (const level of ["read", "none", "removed"]) {
    access(chat, "a", level)
    assert.equal(registerGuest(chat, "a", online).access, level)
    assert.equal(canRead(chat, "a", chat.messages[0]), level === "read")
    for (const event of [post("x"), { type: "chat_react", messageId: 1, emoji: "👍" }, { type: "chat_typing" }]) {
      assert.equal(apply(chat, "a", event).error, "forbidden")
    }
    assert.equal(accessFor(chat, "b"), "write")
    assert.equal(chatInfo(chat, "b", online).people.some(person => "access" in person), false)
  }
  assert.equal(chatInfo(chat, "a", online).people, undefined)
  assert.equal(apply(chat, "a", { type: "chat_name", name: "Other" }).error, "forbidden")
  assert.equal(chatInfo(chat, "owner", new Set()).people[1].access, "removed")
  assert.equal(chat.messages.length, 2)
})

test("changing a preview name never grants chat access or changes a different guest", () => {
  const chat = room("approval")
  access(chat, "b", "write")
  for (const level of ["default", "read", "none"]) {
    access(chat, "a", level)
    const before = accessFor(chat, "a")
    const result = apply(chat, "a", { type: "chat_name", name: "Name " + level, id: "b" })
    assert.equal(result.changed, "name")
    assert.equal(chatInfo(chat, "a", online).self.name, "Name " + level)
    assert.equal(chatInfo(chat, "b", online).self.name, "Riley")
    assert.equal(accessFor(chat, "a"), before)
    assert.equal(apply(chat, "a", post("blocked")).error, "forbidden")
    assert.equal(canRead(chat, "a", result.message), level === "read")
    assert.equal(canRead(chat, "b", result.message), level === "read")
    assert.equal(canRead(chat, "owner", result.message), true)
  }
  mode(chat, "off")
  assert.equal(apply(chat, "a", { type: "chat_name", name: "Sam" }).changed, "name")
  assert.equal(chatInfo(chat, "a", online).people, undefined)
  assert.equal(apply(chat, "unknown", { type: "chat_name", name: "Sam" }).error, "forbidden")
})

test("approval, room pause and restored access do not expose messages from a restricted period", () => {
  const chat = room("approval")
  assert.equal(chatInfo(chat, "a", online).pending, true)
  apply(chat, "owner", post("Before approval"))
  access(chat, "a", "write")
  const first = apply(chat, "a", post("Hey!"))
  assert.equal(canRead(chat, "a", chat.messages[0]), false)
  assert.equal(canRead(chat, "a", first.message), true)
  mode(chat, "off")
  assert.equal(canRead(chat, "a", first.message), false)
  assert.equal(apply(chat, "owner", post("Hidden")).error, "forbidden")
  mode(chat, "open")
  assert.equal(canRead(chat, "a", first.message), true)
  assert.equal(canRead(chat, "b", first.message), false)
  access(chat, "a", "none")
  apply(chat, "b", post("Restricted"))
  access(chat, "a", "write")
  assert.equal(canRead(chat, "a", chat.messages[2]), false)
  assert.equal(apply(chat, "a", { type: "chat_react", messageId: 3, emoji: "👍" }).error, "invalid")
  assert.equal(apply(chat, "a", post("Retry", { requestId: first.message.requestId })).error, "invalid")
  mode(chat, "approval")
  assert.equal(accessFor(chat, "b"), "none")
  assert.equal(accessFor(chat, "a"), "write")
  assert.throws(() => createChat("invalid"))
})

test("chat accepts only bounded text and structural anchors, with one reaction per guest", () => {
  const chat = room()
  for (const text of ["  ", "\u202e", "x".repeat(501), 10]) assert.equal(apply(chat, "a", post(text)).error, "invalid")
  const target = { kind: "heading", index: 0, template: "saas" }
  for (const extra of [{ kind: "constructor" }, { index: -1 }, { index: 1.5 }, { index: 123 }]) {
    assert.equal(apply(chat, "a", post("Note", { target: { ...target, ...extra } })).error, "invalid")
  }
  assert.equal(apply(chat, "a", post("Note", { target: { ...target, template: "portfolio" } })).error, "stale_target")
  const event = post("  <b>Hello</b> ", { author: "owner", target: { ...target, url: "private" } })
  const { message } = apply(chat, "a", event)
  assert.deepEqual(message.target, target)
  assert.equal(message.text, "<b>Hello</b>")
  assert.equal(message.author, "a")
  assert.equal(apply(chat, "a", event).changed, "duplicate")
  assert.equal(chat.messages.length, 1)
  const react = emoji => apply(chat, "b", { type: "chat_react", emoji, messageId: message.id })
  assert.equal(react("invalid").error, "invalid")
  react("👍")
  react("🎉")
  assert.deepEqual(message.reactions, { b: "🎉" })
  react("🎉")
  assert.deepEqual(message.reactions, {})
})

test("history stays within frame and message budgets and send limits are per participant", () => {
  const chat = room()
  for (let i = 0; i < 8; i++) assert.equal(apply(chat, "a", post("hello"), 0).changed, "message")
  assert.equal(apply(chat, "a", post("slow down"), 1000).error, "throttled")
  assert.equal(apply(chat, "b", post("ok"), 1000).changed, "message")
  for (let i = 1; i < 80; i++) apply(chat, "a", post("hi"), i * 6000)
  assert.equal(chat.messages.length, 50)
  for (let i = 80; i <= 100; i++) apply(chat, "a", post("界".repeat(500)), i * 6000)
  assert.ok(Buffer.byteLength(JSON.stringify(chat.messages)) < MAX_BYTES)
  assert.equal(chat.messages.at(-1).id, chat.last)
})

test("rotating guest numbers never evicts an active or moderated participant", () => {
  const chat = room()
  access(chat, "a", "removed")
  const active = new Set(["b"])
  registerGuest(chat, "approved", active)
  access(chat, "approved", "read")
  for (let index = 0; index < 130; index++) {
    assert.ok(registerGuest(chat, "guest" + index, active))
  }
  assert.equal(chat.guests.length, 100)
  assert.equal(registerGuest(chat, "a", active).access, "removed")
  assert.equal(registerGuest(chat, "b", active).number, 2)
  assert.equal(registerGuest(chat, "approved", active).access, "read")
  const snapshot = structuredClone(chat)
  for (const person of snapshot.guests) person.access = "none"
  assert.equal(registerGuest(snapshot, "overflow", active), null)
  assert.equal(accessFor(snapshot, "overflow"), "none")
})

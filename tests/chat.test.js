import assert from "node:assert/strict"
import test from "node:test"
import { MAX_BYTES, secret } from "../src/live/protocol.js"
import { accessFor, applyChatEvent, canRead, chatInfo, createChat, registerGuest } from "../worker/chat.js"
import { issueGrant, participantId, verifyGrant } from "../worker/credentials.js"

const online = new Set(["owner", "a", "b"])
function room(mode = "open") {
  const chat = createChat(mode)
  for (const id of ["a", "b"]) registerGuest(chat, id, online)
  return chat
}
const apply = (chat, id, event, now) => applyChatEvent(chat, id, event, "saas", now)
const access = (chat, id, value) => apply(chat, "owner", { type: "chat_access", id, access: value })
const mode = (chat, value) => apply(chat, "owner", { type: "chat_mode", mode: value })
const post = (text, fields = {}) => ({ type: "chat_post", requestId: secret(), text, ...fields })

test("guest grants bind a browser to its room, survive grant renewal and keep older viewers preview-only", async () => {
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

test("only the owner controls access, including after reconnect and display name changes", () => {
  const chat = room()
  assert.equal(apply(chat, "a", { type: "chat_name", name: "Ada" }).changed, "name")
  assert.equal(apply(chat, "b", { type: "chat_name", name: "ADA" }).error, "name")
  assert.equal(apply(chat, "b", { type: "chat_name", name: "Owner" }).error, "name")
  assert.equal(apply(chat, "a", { type: "chat_access", id: "a", access: "write" }).error, "forbidden")
  assert.equal(apply(chat, "a", { type: "chat_mode", mode: "off" }).error, "forbidden")
  apply(chat, "owner", post("Hello"))
  for (const level of ["read", "none", "removed"]) {
    access(chat, "a", level)
    assert.equal(registerGuest(chat, "a", online).access, level)
    assert.equal(canRead(chat, "a", 1), level === "read")
    for (const event of [post("x"), { type: "chat_react", messageId: 1, emoji: "👍" }, { type: "chat_name", name: "Other" }, { type: "chat_typing" }]) {
      assert.equal(apply(chat, "a", event).error, "forbidden")
    }
    assert.equal(accessFor(chat, "b"), "write")
    assert.equal(chatInfo(chat, "b", online).people.some(person => "access" in person), false)
  }
  assert.equal(chatInfo(chat, "a", online).people, undefined)
  assert.equal(chatInfo(chat, "owner", new Set()).people[1].access, "removed")
  assert.equal(chat.messages.length, 1)
})

test("approval, room pause and restored access do not expose messages from a restricted period", () => {
  const chat = room("approval")
  assert.equal(chatInfo(chat, "a", online).pending, true)
  apply(chat, "owner", post("Before approval"))
  access(chat, "a", "write")
  const first = apply(chat, "a", post("Hey!"))
  assert.equal(canRead(chat, "a", 1), false)
  assert.equal(canRead(chat, "a", 2), true)
  mode(chat, "off")
  assert.equal(canRead(chat, "a", 2), false)
  assert.equal(apply(chat, "owner", post("Hidden")).error, "forbidden")
  mode(chat, "open")
  assert.equal(canRead(chat, "a", 2), true)
  assert.equal(canRead(chat, "b", 2), false)
  access(chat, "a", "none")
  apply(chat, "b", post("Restricted"))
  access(chat, "a", "write")
  assert.equal(canRead(chat, "a", 3), false)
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

test("rotating anonymous guest numbers never evicts an active or moderated participant", () => {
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

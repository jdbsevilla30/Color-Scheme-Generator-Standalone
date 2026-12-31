import { scrypt } from "node:crypto"
import { promisify } from "node:util"
import { secret, TOKEN } from "../src/live/protocol.js"

const encoder = new TextEncoder()
const bytes = (value) => encoder.encode(value)
const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("")
const decode = (value) => Uint8Array.from(value.match(/../g), (pair) => Number.parseInt(pair, 16))
const digest = (value) => crypto.subtle.digest("SHA-256", bytes(value))
const deriveScrypt = promisify(scrypt)
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }

export async function capabilityDigest(value) {
  return hex(await digest(value))
}

export async function matchesCapability(value, expected) {
  return typeof value === "string" && TOKEN.test(value) && Boolean(expected) &&
    crypto.subtle.timingSafeEqual(await digest(value), decode(expected))
}

async function deriveLegacyPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", bytes(password), "PBKDF2", false, ["deriveBits"])
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: decode(salt), iterations: 600000 }, key, 256)
}

export async function passwordVerifier(password) {
  const salt = secret(16)
  const hash = await deriveScrypt(password, decode(salt), 32, scryptOptions)
  return { algorithm: "scrypt", salt, hash: hex(hash) }
}

export async function matchesPassword(password, verifier) {
  if (typeof password !== "string" || !password.length || password.length > 128) return false
  const { algorithm, salt, hash } = verifier
  const candidate = algorithm === "scrypt"
    ? await deriveScrypt(password, decode(salt), 32, scryptOptions)
    : await deriveLegacyPassword(password, salt)
  return crypto.subtle.timingSafeEqual(candidate, decode(hash))
}

function grantKey(room) {
  return crypto.subtle.importKey("raw", decode(room.grantKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
}

// Only the join endpoint sees the private browser key. Bind its room-specific
// public ID into the signed grant so a socket cannot claim a different guest.
export async function participantId(room, key) {
  return (await capabilityDigest("guest:" + room.viewer + ":" + key)).slice(0, 24)
}

export async function issueGrant(room, participant = "") {
  const nonce = secret() + (participant ? "." + participant : "")
  const signature = await crypto.subtle.sign("HMAC", await grantKey(room), bytes(nonce))
  return nonce + "." + hex(signature)
}

export async function verifyGrant(grant, room) {
  if (typeof grant !== "string" || !/^[a-f0-9]{48}(\.[a-f0-9]{24})?\.[a-f0-9]{64}$/.test(grant) || !room.grantKey) return null
  const signed = grant.slice(0, -65)
  if (!await crypto.subtle.verify("HMAC", await grantKey(room), decode(grant.slice(-64)), bytes(signed))) return null
  return { participant: signed.split(".")[1] }
}

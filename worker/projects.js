import { DurableObject } from "cloudflare:workers"
import { ID, KEY } from "../src/projects/model.js"
import { projectAction, projectRole, ProjectError } from "../src/projects/actions.js"

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" }
const respond = (data, status = 200) => Response.json(data, { status, headers })
const inaccessible = "This project is unavailable. Check the link or ask the owner for access."
const maxBytes = 32768

async function readCommand(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxBytes) throw new Error()
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.length > maxBytes) {
      await reader.cancel()
      throw new Error()
    }
    bytes.set(value, size)
    size += value.length
  }
  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)))
  if (!data || typeof data.action !== "string") throw new Error()
  return data
}

export async function projectRequest(request, env) {
  const url = new URL(request.url)
  const match = /^\/api\/projects\/([a-f0-9]{32})(\/watch)?$/.exec(url.pathname)
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (!match || url.search || request.headers.get("Origin") !== url.origin ||
      (url.protocol !== "https:" && !local)) return respond({ message: inaccessible }, 403)
  const watching = Boolean(match[2])
  if (watching ? request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
    : request.method !== "POST" || request.headers.get("Content-Type") !== "application/json") {
    return respond({ message: "Invalid request." }, 400)
  }
  const auth = request.headers.get("Authorization")
  if (!watching && !/^Bearer [a-f0-9]{64}$/.test(auth ?? "")) return respond({ message: inaccessible }, 403)
  try {
    const key = request.headers.get("CF-Connecting-IP") ?? "local"
    const permitted = async limit => !limit || (await limit.limit({ key })).success
    if (!(await permitted(env.PROJECT_REQUESTS))) return respond({ message: "Too many requests. Try again shortly." }, 429)
    const space = env.PROJECT_SPACES.get(env.PROJECT_SPACES.idFromName(match[1]))
    if (watching) return await space.fetch(request)
    let command
    try { command = await readCommand(request) }
    catch { return respond({ message: "Invalid or oversized project data." }, 400) }
    if (command.action === "initialize" && !(await permitted(env.PROJECT_CREATIONS))) {
      return respond({ message: "Please wait before starting another library." }, 429)
    }
    return await space.fetch("https://project.internal/", {
      method: "POST", headers: { Authorization: auth }, body: JSON.stringify(command),
    })
  } catch {
    return respond({ message: "Project storage is temporarily unavailable." }, 503)
  }
}

// Credentials are independent 256-bit capabilities. Persist only digests,
// never the Authorization header or a client's first socket frame.
async function credential(token) {
  if (typeof token !== "string" || !KEY.test(token)) throw new ProjectError(inaccessible, 403)
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  return {
    digest: Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join(""),
    matches: stored => typeof stored === "string" && KEY.test(stored) &&
      crypto.subtle.timingSafeEqual(digest, Uint8Array.from(stored.match(/../g), pair => parseInt(pair, 16))),
  }
}

export class ProjectSpace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.pending = new Map()
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))
  }

  async fetch(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") return this.watch()
    try {
      const command = await request.json()
      const auth = await credential(request.headers.get("Authorization")?.slice(7))
      const data = await this.ctx.storage.transaction(async tx => {
        const owner = await tx.get("owner")
        if (command.action === "initialize") {
          if (owner && !auth.matches(owner)) throw new ProjectError(inaccessible, 403)
          if (!owner) await tx.put("owner", auth.digest)
          return { ready: true }
        }
        const access = { owner: auth.matches(owner), matches: auth.matches, grant: command.grant, cloud: true }
        return projectAction(tx, command, access)
      })
      // Notify only after commits. Never include project data, keys, library
      // membership or a collaborator's private details on the socket.
      if (data.deleted || data.project && command.action !== "read") {
        this.notify(command.projectId, data.project?.seq,
          command.action === "revoke" ? command.id : null, data.deleted)
      }
      return respond(data)
    } catch (error) {
      if (error instanceof ProjectError) return respond({ message: error.message }, error.status)
      return respond({ message: "Project storage is temporarily unavailable." }, 503)
    }
  }

  watch() {
    if (this.ctx.getWebSockets().length >= 60 || this.pending.size >= 10) return new Response(null, { status: 429 })
    const [client, socket] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(socket)
    this.pending.set(socket, setTimeout(() => this.close(socket), 10000))
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket, raw) {
    if (!this.pending.has(socket) || typeof raw !== "string" || raw.length > 384) return this.close(socket)
    try {
      const { token, projectId, grant } = JSON.parse(raw)
      if (typeof projectId !== "string" || !ID.test(projectId)) return this.close(socket)
      const auth = await credential(token)
      const owner = auth.matches(await this.ctx.storage.get("owner"))
      const record = await this.ctx.storage.get("project:" + projectId)
      if (!this.pending.has(socket) || !projectRole(record, { owner, grant, matches: auth.matches })) return this.close(socket)
      clearTimeout(this.pending.get(socket))
      this.pending.delete(socket)
      socket.serializeAttachment({ projectId, grant: owner ? null : grant })
      socket.send(JSON.stringify({ type: "changed", seq: record.seq }))
      this.presence(projectId)
    } catch { this.close(socket) }
  }

  members(id) {
    return this.ctx.getWebSockets().filter(socket => socket.deserializeAttachment()?.projectId === id)
  }

  notify(id, seq, revoked, deleted) {
    for (const socket of this.members(id)) {
      if (deleted || revoked && socket.deserializeAttachment().grant === revoked) this.close(socket)
      else this.send(socket, { type: "changed", seq })
    }
    if (revoked) this.presence(id)
  }

  presence(id) {
    const sockets = this.members(id)
    for (const socket of sockets) this.send(socket, { type: "presence", count: sockets.length })
  }

  send(socket, event) {
    try { socket.send(JSON.stringify(event)) }
    catch { this.close(socket) }
  }

  close(socket) {
    clearTimeout(this.pending.get(socket))
    this.pending.delete(socket)
    try {
      socket.serializeAttachment(null)
      socket.close(1000, "Closed")
    } catch { /* The other side disconnected first. */ }
  }

  webSocketClose(socket) {
    const id = socket.deserializeAttachment()?.projectId
    this.close(socket)
    if (id) this.presence(id)
  }

  webSocketError(socket) { this.webSocketClose(socket) }
}

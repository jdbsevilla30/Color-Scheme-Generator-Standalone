import { DurableObject } from "cloudflare:workers"
import { normalizeDesign } from "../src/design/contract.js"
import { changesBetween, mergeDesign, projection, permits, secret, TOKEN, VERSION, MAX_BYTES, HOUR, MAX_LIFETIME, FLAGS, CLOSE, PING, PONG } from "../src/live/protocol.js"
import { capabilityDigest, matchesCapability, matchesGrant, issueGrant, matchesPassword, passwordVerifier } from "./credentials.js"
import { headers, metric, readBody, reply } from "./http.js"
import { artifact } from "./artifacts.js"

const HANDSHAKE = 10000
const SWEEP = 30000
const IDLE = 95000
const VIEWERS = 20
const PENDING = 5
const frame = (type, payload = {}) => JSON.stringify({ v: VERSION, type, ...payload })
const failure = (code, status = 400, detail = {}) => reply({ code, ...detail }, status)
const terminal = (code) => failure(code, 410)

function settings(input, current, createdAt, now) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid settings")
  const policy = { ...current?.policy }
  for (const flag of Object.keys(FLAGS)) {
    const value = input[flag] ?? policy[flag] ?? false
    if (typeof value !== "boolean") throw new Error("Invalid permission")
    policy[flag] = value
  }
  const { password } = input
  if (password !== undefined && (typeof password !== "string" || password.length > 128)) throw new Error("Invalid password")
  const duration = input.durationMs
  if (duration !== undefined && (!Number.isSafeInteger(duration) || duration < 60000)) throw new Error("Invalid lifetime")
  const expiresAt = duration === undefined && current ? current.expiresAt : Math.min(now + (duration ?? HOUR), createdAt + MAX_LIFETIME)
  return { policy, password, expiresAt }
}

export class LiveRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.queue = Promise.resolve()
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
  }

  serialize(callback) {
    const next = this.queue.then(callback)
    this.queue = next.catch(() => {})
    return next
  }

  async schedule(room) {
    if (!room) return
    let next = room.reason ? room.removeAt : room.expiresAt
    if (!room.reason) {
      for (const socket of this.ctx.getWebSockets()) {
        const member = socket.deserializeAttachment()
        if (!member?.role) next = Math.min(next, member.connectedAt + HANDSHAKE)
        else next = Math.min(next, Date.now() + SWEEP)
      }
    }
    const existing = await this.ctx.storage.getAlarm()
    if (existing === null || existing > next) await this.ctx.storage.setAlarm(Math.max(Date.now() + 1, next))
  }

  async save(room) {
    await this.schedule(room)
    await this.ctx.storage.put("room", room)
  }

  async load() {
    const room = await this.ctx.storage.get("room")
    if (!room) return null
    if (room.reason && Date.now() >= room.removeAt) {
      await this.ctx.storage.deleteAll()
      return null
    }
    if (!room.reason && Date.now() >= room.expiresAt) return this.terminate(room, "expired")
    return room
  }

  send(socket, type, payload) {
    try {
      if (socket.bufferedAmount > MAX_BYTES * 4) {
        this.close(socket, 1013, "Delivery backlog")
        this.announcePresence()
        return false
      }
      socket.send(frame(type, payload))
      return true
    } catch {
      this.close(socket, 1011, "Delivery failed")
      return false
    }
  }

  close(socket, code, reason) {
    const member = socket.deserializeAttachment()
    if (member?.closed) return
    socket.serializeAttachment({ closed: true })
    try { socket.close(code, reason) } catch { /* Socket already closed. */ }
    if (member?.role) metric("socket_closed", { role: member.role, code })
  }

  members(role) {
    return this.ctx.getWebSockets().filter((socket) => {
      const member = socket.deserializeAttachment()
      return !member?.closed && (role ? member?.role === role : member?.role)
    })
  }

  announcePresence() {
    if (this.presenceTimer) return
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null
      return this.serialize(async () => {
        const room = await this.load()
        if (!room || room.reason) return
        const viewers = this.members("viewer")
        const owners = this.members("owner")
        metric("presence", { owners: owners.length, viewers: viewers.length })
        for (const socket of viewers) this.send(socket, "presence", { ownerOnline: Boolean(owners.length) })
        for (const socket of owners) this.send(socket, "presence", { ownerOnline: true, viewerCount: viewers.length })
      }).catch(() => {})
    }, 100)
  }

  async terminate(room, reason) {
    const closed = { owner: room.owner, viewer: room.viewer, reason, removeAt: Date.now() + MAX_LIFETIME }
    await this.save(closed)
    metric("room_closed", { reason })
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment()?.role) this.send(socket, "terminal", { code: reason })
      this.close(socket, CLOSE[reason], "")
    }
    return closed
  }

  policyPayload(room) {
    return { policyVersion: room.policyVersion, permissions: room.policy, expiresAt: room.expiresAt }
  }

  snapshot(socket, room, member) {
    return this.send(socket, "snapshot", {
      ...this.policyPayload(room),
      ...(member.role === "owner" && { passwordRequired: Boolean(room.password) }),
      state: member.role === "owner" ? room.design : projection(room.design),
      designVersion: room.designVersion,
      ownerOnline: Boolean(this.members("owner").length),
    })
  }

  async create(room, body) {
    const { owner, viewer, state } = body
    if (room) {
      if (!(await matchesCapability(owner, room.owner)) || !(await matchesCapability(viewer, room.viewer))) return failure("unavailable", 404)
      return room.reason ? terminal(room.reason) : reply(this.policyPayload(room))
    }
    if (typeof owner !== "string" || typeof viewer !== "string" || !TOKEN.test(owner) || !TOKEN.test(viewer) || owner === viewer) return failure("invalid")
    let design, proposed
    const createdAt = Date.now()
    try {
      design = normalizeDesign(state)
      proposed = settings(body.settings, null, createdAt, createdAt)
    } catch {
      return failure("invalid")
    }
    const { policy, password, expiresAt } = proposed
    const next = {
      owner: await capabilityDigest(owner), viewer: await capabilityDigest(viewer),
      design, policy, password: password ? await passwordVerifier(password) : null,
      grantKey: secret(32), generation: 1, createdAt, expiresAt, designVersion: 1, policyVersion: 1,
    }
    await this.save(next)
    metric("room_created")
    return reply(this.policyPayload(next), 201)
  }

  async join(room, body) {
    if (!(await matchesCapability(body.viewer, room.viewer))) return failure("unavailable", 404)
    if (room.reason) return terminal(room.reason)
    if (room.password) {
      if (!body.password) return failure("auth_required", 401)
      const now = Date.now()
      const window = room.passwordAttempts?.until > now ? room.passwordAttempts : { until: now + 60000, count: 0 }
      if (window.count >= 12) return failure("throttled", 429, { retryAfterMs: window.until - now })
      room.passwordAttempts = { ...window, count: window.count + 1 }
      await this.ctx.storage.put("room", room)
      if (!(await matchesPassword(body.password, room.password))) return failure("auth_required", 401)
    }
    if (Date.now() >= room.expiresAt) return terminal((await this.terminate(room, "expired")).reason)
    return reply({ grant: await issueGrant(room) })
  }

  async updateSettings(room, body) {
    if (body.expectedPolicyVersion !== room.policyVersion) return failure("conflict", 409, {
      ...this.policyPayload(room), passwordRequired: Boolean(room.password),
    })
    let proposed
    try { proposed = settings(body.settings, room, room.createdAt, Date.now()) } catch { return failure("invalid") }
    const { policy, expiresAt, password } = proposed
    const next = { ...room, policy, expiresAt, policyVersion: room.policyVersion + 1 }
    if (password !== undefined) {
      next.password = password ? await passwordVerifier(password) : null
      next.grantKey = secret(32)
      next.generation++
      delete next.passwordAttempts
    }
    if (Date.now() >= room.expiresAt || Date.now() >= expiresAt) return terminal((await this.terminate(room, "expired")).reason)
    await this.save(next)
    if (password !== undefined) {
      for (const socket of this.members("viewer")) {
        this.send(socket, "error", { code: "auth_required" })
        this.close(socket, CLOSE.auth_required, "")
      }
      this.announcePresence()
    }
    const result = { ...this.policyPayload(next), passwordRequired: Boolean(next.password) }
    for (const socket of this.members()) this.send(socket, "policy", this.policyPayload(next))
    return reply(result)
  }

  fetch(request) {
    return this.serialize(async () => {
      const room = await this.load()
      if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") return this.upgrade(room)
      const action = new URL(request.url).pathname.slice(1)
      const body = await readBody(request)
      if (action === "create") return this.create(room, body)
      if (!room) return failure("unavailable", 404)
      if (action === "join") return this.join(room, body)
      const capability = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1]
      if (action === "artifact") {
        if (room.reason || !(await matchesGrant(capability, room))) return failure("auth_required", 401)
        if (Date.now() >= room.expiresAt) return terminal((await this.terminate(room, "expired")).reason)
        if (typeof body.format !== "string" || typeof body.copy !== "boolean" || !permits(room.policy, body.format, body.copy)) return failure("forbidden", 403)
        const { body: output, type } = artifact(room.design, body.format)
        if (Date.now() >= room.expiresAt) return terminal((await this.terminate(room, "expired")).reason)
        return new Response(output, { headers: { ...headers, "Content-Type": type, "Content-Disposition": 'attachment; filename="' + body.format + '"' } })
      }
      if (!(await matchesCapability(capability, room.owner))) return failure("unavailable", 404)
      if (room.reason) return action === "end" || action === "revoke" ? reply({ code: room.reason }) : terminal(room.reason)
      if (Date.now() >= room.expiresAt) return terminal((await this.terminate(room, "expired")).reason)
      if (action === "settings") return this.updateSettings(room, body)
      if (action === "end" || action === "revoke") {
        const result = await this.terminate(room, action === "end" ? "ended" : "revoked")
        return reply({ code: result.reason })
      }
      return failure("unavailable", 404)
    })
  }

  async upgrade(room) {
    if (!room) return failure("unavailable", 404)
    // The first frame establishes what the peer may learn about an existing room.
    const pending = this.ctx.getWebSockets("pending").filter((socket) => {
      const member = socket.deserializeAttachment()
      return !member?.closed && !member?.role
    })
    if (pending.length >= PENDING) return failure("capacity", 429)
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server, ["pending"])
    const connectedAt = Date.now()
    server.serializeAttachment({ connectedAt })
    const alarm = await this.ctx.storage.getAlarm()
    if (alarm === null || alarm > connectedAt + HANDSHAKE) await this.ctx.storage.setAlarm(connectedAt + HANDSHAKE)
    return new Response(null, { status: 101, webSocket: client })
  }

  async authenticate(socket, member, room, event) {
    if (Date.now() >= member.connectedAt + HANDSHAKE || event.type !== "auth") return this.close(socket, 1008, "Authentication required")
    if (!room) return this.close(socket, CLOSE.unavailable, "")
    const owner = await matchesCapability(event.capability, room.owner)
    if (room.reason) {
      if (owner) this.send(socket, "terminal", { code: room.reason })
      return this.close(socket, CLOSE[owner ? room.reason : "unavailable"], "")
    }
    const authorized = owner || await matchesGrant(event.capability, room)
    if (!authorized) return this.close(socket, CLOSE.auth_required, "")
    if (Date.now() >= room.expiresAt) {
      await this.terminate(room, "expired")
      return
    }
    if (!owner && this.members("viewer").length >= VIEWERS) {
      this.send(socket, "error", { code: "capacity" })
      return this.close(socket, 1013, "Room full")
    }
    if (owner) for (const previous of this.members("owner")) this.close(previous, CLOSE.replaced, "")
    const next = { ...member, role: owner ? "owner" : "viewer", generation: room.generation, rateAt: Date.now(), count: 0 }
    socket.serializeAttachment(next)
    metric("socket_authenticated", { role: next.role })
    this.snapshot(socket, room, next)
    this.announcePresence()
  }

  async publish(socket, member, room, event) {
    const { requestId, baseVersion, changes } = event
    if (typeof requestId !== "string" || !TOKEN.test(requestId) || !Number.isSafeInteger(baseVersion)) return this.send(socket, "error", { code: "invalid" })
    if (member.requestId === requestId) return this.send(socket, "ack", { requestId, designVersion: member.ackVersion })
    if (baseVersion !== room.designVersion) {
      this.send(socket, "error", { code: "conflict", requestId })
      return this.snapshot(socket, room, member)
    }
    let design
    try { design = mergeDesign(room.design, changes) } catch { return this.send(socket, "error", { code: "invalid", requestId }) }
    const previous = projection(room.design)
    const delta = changesBetween(previous, projection(design))
    const changed = Object.keys(changesBetween(room.design, design)).length > 0
    const version = room.designVersion + Number(changed)
    if (Date.now() >= room.expiresAt) {
      await this.terminate(room, "expired")
      return
    }
    if (changed) await this.ctx.storage.put("room", { ...room, design, designVersion: version })
    if (Date.now() >= room.expiresAt) {
      await this.terminate(room, "expired")
      return
    }
    socket.serializeAttachment({ ...member, requestId, ackVersion: version })
    this.send(socket, "ack", { requestId, designVersion: version })
    if (changed) {
      for (const viewer of this.members("viewer")) this.send(viewer, "delta", { baseVersion, designVersion: version, changes: delta })
    }
  }

  webSocketMessage(socket, raw) {
    return this.serialize(async () => {
      const member = socket.deserializeAttachment()
      if (!member || member.closed) return
      if (typeof raw !== "string" || raw.length > MAX_BYTES || new TextEncoder().encode(raw).length > MAX_BYTES) return this.close(socket, 1009, "Frame too large")
      let event
      try { event = JSON.parse(raw) } catch { return this.close(socket, 1008, "Invalid protocol") }
      if (event?.v !== VERSION || typeof event.type !== "string") return this.close(socket, 1008, "Invalid protocol")
      const room = await this.load()
      if (!member.role) return this.authenticate(socket, member, room, event)
      if (!room || room.reason) return
      if (member.role === "viewer" && member.generation !== room.generation) return this.close(socket, CLOSE.auth_required, "")
      const now = Date.now()
      if (now - member.rateAt >= 1000) {
        member.rateAt = now
        member.count = 0
      }
      if (++member.count > 20) return this.close(socket, 1008, "Message limit exceeded")
      socket.serializeAttachment(member)
      if (event.type === "publish" && member.role === "owner") return this.publish(socket, member, room, event)
      if (event.type === "resync" && now - (member.resyncAt ?? 0) >= 1000) {
        socket.serializeAttachment({ ...member, resyncAt: now })
        return this.snapshot(socket, room, member)
      }
      if (event.type !== "resync") this.send(socket, "error", { code: "invalid" })
    }).catch(() => this.close(socket, 1011, "Service unavailable"))
  }

  webSocketClose(socket) {
    return this.serialize(() => {
      this.close(socket, 1000, "")
      this.announcePresence()
    })
  }

  webSocketError(socket) {
    return this.serialize(() => {
      this.close(socket, 1011, "")
      this.announcePresence()
    })
  }

  alarm() {
    return this.serialize(async () => {
      const room = await this.load()
      const now = Date.now()
      let pendingDeadline = Infinity
      for (const socket of this.ctx.getWebSockets()) {
        const member = socket.deserializeAttachment()
        if (!member || member.closed) continue
        const last = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? member.connectedAt
        const deadline = member.role ? last + IDLE : member.connectedAt + HANDSHAKE
        if (deadline <= now) {
          this.close(socket, 1008, "Connection timed out")
          metric("socket_idle_cleanup", { role: member.role ?? "pending" })
          if (member.role) this.announcePresence()
        } else if (!member.role) pendingDeadline = Math.min(pendingDeadline, deadline)
      }
      await this.schedule(room)
      const alarm = await this.ctx.storage.getAlarm()
      if (Number.isFinite(pendingDeadline) && (alarm === null || pendingDeadline < alarm)) await this.ctx.storage.setAlarm(pendingDeadline)
    })
  }
}

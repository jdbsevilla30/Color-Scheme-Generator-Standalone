import { ROOM } from "../src/live/protocol.js"
import { isLocalHost } from "../src/live/fragment.js"
import { projectRequest } from "./projects.js"
export { ProjectSpace } from "./projects.js"
export { LiveRoom } from "./room.js"

import { headers, metric, readBody, reply } from "./http.js"

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith("/api/projects/")) return projectRequest(request, env)
    if (!url.pathname.startsWith("/api/live/")) return env.ASSETS?.fetch(request) ?? new Response(null, { status: 404 })
    if (url.protocol !== "https:" && !isLocalHost(url.hostname)) return reply({ code: "unavailable" }, 403)
    const origin = request.headers.get("Origin")
    const origins = (env.LIVE_ORIGINS ?? "").split(",").map((value) => value.trim())
    if (!origin || (origin !== url.origin && !origins.includes(origin))) return reply({ code: "unavailable" }, 403)

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, PATCH, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Expose-Headers": "Content-Disposition",
      Vary: "Origin",
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, ...cors } })
    const respond = (response) => {
      if (response.status === 101) return response
      const result = new Response(response.body, response)
      for (const [key, value] of Object.entries(cors)) result.headers.set(key, value)
      return result
    }
    const match = /^\/api\/live\/sessions(?:\/([a-f0-9]{32})\/(join|settings|end|revoke|artifact|socket))?$/.exec(url.pathname)
    const methods = { create: "POST", join: "POST", settings: "PATCH", end: "POST", revoke: "POST", artifact: "POST", socket: "GET" }
    const action = match?.[2] ?? "create"
    if (!match || request.method !== methods[action]) return respond(reply({ code: "unavailable" }, 404))
    const limiter = { create: env.LIVE_CREATE_LIMIT, join: env.LIVE_JOIN_LIMIT, socket: env.LIVE_SOCKET_LIMIT }[action]
    try {
      const source = request.headers.get("CF-Connecting-IP") ?? "local"
      if (limiter && !(await limiter.limit({ key: source })).success) {
        metric("source_limit", { action })
        return respond(reply({ code: "throttled" }, 429))
      }
      let id = match[1]
      let body
      if (action !== "socket") {
        try { body = await readBody(request) } catch { return respond(reply({ code: "invalid" }, 400)) }
      }
      if (action === "create") id = body.id
      if (typeof id !== "string" || !ROOM.test(id)) return respond(reply({ code: "invalid" }, 400))
      const room = env.LIVE_ROOMS.get(env.LIVE_ROOMS.idFromName(id))
      if (action === "socket") return respond(await room.fetch(request))
      const response = await room.fetch("https://room.internal/" + action, {
        method: "POST",
        headers: { Authorization: request.headers.get("Authorization") ?? "" },
        body: JSON.stringify(body),
      })
      if (action === "join" && !response.ok) metric("join_rejected", { status: response.status })
      if (action === "artifact" && !response.ok) metric("artifact_rejected", { status: response.status })
      return respond(response)
    } catch {
      metric("service_error", { action })
      return respond(reply({ code: "service_unavailable" }, 503))
    }
  },
}

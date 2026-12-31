import { VERSION, PING, PONG, CLOSE, TERMINAL, MAX_LIFETIME, TOKEN, retryDelay, secret } from "./protocol.js"
import { isLocalHost } from "./fragment.js"

function serviceOrigin(config) {
  try {
    const url = new URL(config === "same-origin" ? location.origin : config)
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null
    if (url.protocol === "https:" || (url.protocol === "http:" && isLocalHost(url.hostname))) return url.origin
  } catch { /* A missing service config leaves standard sharing available. */ }
  return null
}

const liveApi = import.meta.env.VITE_LIVE_API ?? (import.meta.env.MODE === "live" ? "same-origin" : undefined)
export const api = serviceOrigin(liveApi?.trim())
const OWNER = "color-scheme-live-owner"
const VIEWER = "color-scheme-live-viewer"
const memory = new Map()

function stored(key) {
  if (memory.has(key)) return memory.get(key)
  try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null }
}

function store(key, value) {
  memory.set(key, value)
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else sessionStorage.removeItem(key)
  } catch { /* Use the current document's copy. */ }
}

export const readOwner = (scope = "") => stored(OWNER + scope)
export const saveOwner = (owner, scope = "") => store(OWNER + scope, owner)
export const readViewer = () => stored(VIEWER)
export const saveViewer = (viewer) => store(VIEWER, viewer)

// Separate from the shared link and from project accounts. Only the random
// per-room key lives across tabs. Names, permissions and chat stay server-side.
const GUEST = "color-scheme-live-guest-"
export async function participantKey(id) {
  const key = GUEST + id
  function readOrCreate() {
    const now = Date.now()
    try {
      for (const item of Object.keys(localStorage)) {
        if (!item.startsWith(GUEST)) continue
        const [expires, token] = (localStorage.getItem(item) ?? "").split(".")
        if (!(Number(expires) > now) || !TOKEN.test(token)) localStorage.removeItem(item)
        else if (item === key) return token
      }
      const value = secret()
      localStorage.setItem(key, (now + MAX_LIFETIME) + "." + value)
      return value
    } catch {
      const saved = stored(key)
      const value = typeof saved === "string" && TOKEN.test(saved) ? saved : secret()
      store(key, value)
      return value
    }
  }
  try {
    if (navigator.locks) return await navigator.locks.request(key, readOrCreate)
  } catch { /* Private browsing can disable origin locks. */ }
  return readOrCreate()
}

export function forgetParticipant(id) {
  store(GUEST + id, null)
  try { localStorage.removeItem(GUEST + id) } catch { /* Storage may be disabled. */ }
}

export const messages = {
  ...TERMINAL,
  auth_required: "Enter the current session password.",
  name_required: "Enter a valid display name.",
  forbidden: "This export is disabled by the host.",
  capacity: "This session is full. Try again when a viewer leaves.",
  throttled: "Too many requests. Wait a minute and try again.",
  conflict: "Settings changed in another connection. Review the current settings and apply again.",
  service_unavailable: "Live sharing is unavailable. Check the live service and try again.",
  invalid: "Check the live settings and try again.",
  replaced: "This session was opened in another editor tab.",
}

/** @param {{bearer?: string, method?: string, raw?: boolean, signal?: AbortSignal}} [options] */
export async function liveRequest(path, body, options = {}) {
  const { bearer, method = "POST", raw = false, signal } = options
  if (!api) throw Object.assign(new Error(messages.service_unavailable), { code: "service_unavailable" })
  let response
  try {
    response = await fetch(api + "/api/live/sessions" + path, {
      method, body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
      signal: signal ?? AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", ...(bearer && { Authorization: "Bearer " + bearer }) },
    })
  } catch {
    throw Object.assign(new Error(messages.service_unavailable), { code: "service_unavailable" })
  }
  if (raw && response.ok) return response
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const code = data?.code ?? "service_unavailable"
    throw Object.assign(new Error(messages[code] ?? messages.service_unavailable), data, { code })
  }
  return data
}

export function connect({ id, authorize, onEvent, onStatus }) {
  let socket, retry, heartbeat, deadline, lastPong
  let attempt = 0
  let stopped = false
  let generation = 0

  function clearConnection() {
    clearTimeout(deadline)
    clearInterval(heartbeat)
    heartbeat = null
    if (socket) {
      socket.onclose = null
      socket.close()
      socket = null
    }
  }

  function stop() {
    stopped = true
    generation++
    clearTimeout(retry)
    clearConnection()
  }

  function failed(code, details = {}) {
    clearConnection()
    if (code && (TERMINAL[code] || ["auth_required", "name_required", "replaced", "capacity", "throttled"].includes(code))) {
      stop()
      onStatus(code, details)
    } else if (attempt < 8) {
      onStatus("Reconnecting")
      retry = setTimeout(open, retryDelay(attempt++))
    } else {
      stop()
      onStatus("Disconnected")
    }
  }

  async function open() {
    if (stopped) return
    const current = ++generation
    try {
      const capability = await authorize()
      if (stopped || current !== generation) return
      const url = new URL(api + "/api/live/sessions/" + id + "/socket")
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
      const connection = socket = new WebSocket(url)
      deadline = setTimeout(() => failed(), 12000)
      connection.onopen = () => send("auth", { capability, chat: true })
      connection.onmessage = ({ data }) => {
        if (socket !== connection) return
        if (data === PONG) {
          lastPong = Date.now()
          return
        }
        let event
        try { event = JSON.parse(data) } catch { return }
        if (event?.v !== VERSION) return
        if (event.type === "snapshot") {
          clearTimeout(deadline)
          if (!heartbeat) {
            lastPong = Date.now()
            heartbeat = setInterval(() => {
              if (Date.now() - lastPong > 65000) return failed()
              socket.send(PING)
            }, 30000)
          }
          attempt = 0
          onStatus("Connected")
        }
        if (event.type === "terminal" || (event.type === "error" && ["auth_required", "capacity"].includes(event.code))) return failed(event.code)
        onEvent(event)
      }
      connection.onclose = ({ code }) => {
        if (socket !== connection) return
        // Viewer terminal and ambiguous closes both go through join on reconnect, unless a terminal frame arrived.
        const reason = Object.keys(CLOSE).find((key) => CLOSE[key] === code)
        failed(["unavailable", "replaced", "auth_required", "removed"].includes(reason) ? reason : undefined)
      }
    } catch (error) {
      if (!stopped && current === generation) failed(error.code, error)
    }
  }

  function send(type, payload) {
    if (socket?.readyState !== WebSocket.OPEN) return false
    if (socket.bufferedAmount > 65536) {
      failed()
      return false
    }
    socket.send(JSON.stringify({ v: VERSION, type, ...payload }))
    return true
  }

  open()
  return { send, stop }
}

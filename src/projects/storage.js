import { projectAction, ProjectError } from "./actions.js"

export const cloudAvailable = import.meta.env.MODE === "live"
const DATABASE = "csg-projects-v1"

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore("records")
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error("Another tab is updating the library. Close it and try again."))
  })
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function localAction(command) {
  const db = await openDatabase()
  try {
    const reading = ["list", "version", "read"].includes(command.action)
    const transaction = db.transaction("records", reading ? "readonly" : "readwrite")
    const store = transaction.objectStore("records")
    const complete = new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(true)
      transaction.onabort = () => reject(transaction.error)
    })
    const adapter = {
      get: key => result(store.get(key)),
      put: (key, value) => result(store.put(value, key)),
      delete: key => result(store.delete(key)),
    }
    try {
      const output = await projectAction(adapter, command, { owner: true, cloud: false })
      await complete
      if (!reading) notifyLocal(command.projectId)
      return output
    } catch (error) {
      try { transaction.abort() } catch { /* Already aborted. */ }
      await complete.catch(() => {})
      throw error
    }
  } finally { db.close() }
}

function notifyLocal(id) {
  try {
    const channel = new BroadcastChannel(DATABASE)
    try { channel.postMessage(id) } finally { channel.close() }
  } catch { /* A blocked notification does not undo a committed save. */ }
}

export function observeLocal(refresh) {
  try {
    const channel = new BroadcastChannel(DATABASE)
    channel.onmessage = event => refresh(event.data)
    return () => channel.close()
  } catch {
    // Focus and visibility changes still refresh the open project.
    return () => {}
  }
}

export async function sendCommand(access, command) {
  if (!access?.cloud) {
    try { return await localAction(command) } catch (error) {
      if (error instanceof ProjectError) throw error
      throw new ProjectError("Browser storage is blocked or full. Free some space and try again.", 503)
    }
  }
  if (!cloudAvailable) throw new ProjectError("Open this link in the cloud edition to connect.", 503)
  let response, payload
  try {
    response = await fetch("/api/projects/" + access.space, {
      method: "POST", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + access.token },
      body: JSON.stringify({ ...command, grant: access.grant }),
      signal: AbortSignal.timeout(12000),
    })
    payload = await response.json()
  } catch {
    throw new ProjectError("Cloud unavailable. Check your connection and retry.", 503)
  }
  if (!response.ok) throw new ProjectError(payload.message || "Could not save this change.", response.status)
  return payload
}

// Sockets carry only change notices. Every read and write is independently
// authorized over HTTPS, including after reconnect and role revocation.
export function watchProject(access, refresh, presence) {
  if (!access.cloud) return observeLocal(id => { if (id === access.projectId) refresh() })
  let stopped = false, socket, timer, heartbeat, last, attempt = 0
  function reconnect() {
    clearInterval(heartbeat)
    if (stopped) return
    presence(0)
    refresh()
    timer = setTimeout(connect, Math.min(15000, 750 * 2 ** attempt++))
  }
  function connect() {
    if (stopped) return
    const url = new URL("/api/projects/" + access.space + "/watch", location.origin)
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
    try { socket = new WebSocket(url) }
    catch { reconnect(); return }
    socket.onopen = () => {
      socket.send(JSON.stringify({ projectId: access.projectId, grant: access.grant, token: access.token }))
      last = Date.now()
      heartbeat = setInterval(() => {
        if (Date.now() - last > 65000) socket.close()
        else if (socket.readyState === WebSocket.OPEN) socket.send("ping")
      }, 25000)
    }
    socket.onmessage = ({ data }) => {
      last = Date.now()
      if (data === "pong") return
      const event = JSON.parse(data)
      if (event.type === "presence") {
        presence(event.count)
        attempt = 0
      } else if (event.type === "changed") refresh(event.seq)
    }
    socket.onclose = reconnect
  }
  connect()
  return () => {
    stopped = true
    clearInterval(heartbeat)
    clearTimeout(timer)
    socket?.close()
  }
}

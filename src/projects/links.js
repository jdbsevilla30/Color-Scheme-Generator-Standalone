import { ID, KEY, randomId } from "./model.js"

const LIBRARY = "csg-cloud-library-v1"
const TAB = "csg-open-project-v1"
export const projectFragment = hash => /^#(?:project|library)(?:=|$)/.test(hash)
export const makeLibrary = () => ({ space: randomId(), token: randomId(32) })

function validLibrary(link) {
  return typeof link?.space === "string" && ID.test(link.space) && typeof link.token === "string" && KEY.test(link.token)
}

export function readLibrary() {
  try {
    const library = JSON.parse(localStorage.getItem(LIBRARY))
    return validLibrary(library) ? { space: library.space, token: library.token, cloud: true } : null
  } catch { return null }
}

export function rememberLibrary(library) {
  try {
    if (library) localStorage.setItem(LIBRARY, JSON.stringify(library))
    else localStorage.removeItem(LIBRARY)
    return true
  } catch { return false }
}

export function observeLibrary(onChange) {
  const refresh = event => {
    if (event.key === LIBRARY || event.key === null) onChange(readLibrary())
  }
  window.addEventListener("storage", refresh)
  return () => window.removeEventListener("storage", refresh)
}

const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("")

// An owner can copy a role link on another device. Only the digest of the
// invitation is kept on the server. A replacement always gets a new ID.
export async function invitation(library, projectId, grant) {
  const bytes = new TextEncoder()
  const key = await crypto.subtle.importKey("raw", bytes.encode(library.token),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const scope = ["project-v1", library.space, projectId, grant].join(".")
  const token = hex(await crypto.subtle.sign("HMAC", key, bytes.encode(scope)))
  const digest = hex(await crypto.subtle.digest("SHA-256", bytes.encode(token)))
  return { token, digest }
}

export function projectLink(location, { space, token, projectId = "", grant = "" }) {
  const url = new URL(location)
  url.search = ""
  url.hash = projectId ? "project=" + [space, projectId, grant, token].join(".") : "library=" + space + "." + token
  return url.href
}

export function parseLink(hash) {
  const [type, value, ...extra] = hash.split("=")
  if (extra.length || !value) return null
  const fields = value.split(".")
  const space = fields.shift()
  const token = fields.pop()
  if (!validLibrary({ space, token })) return null
  if (type === "#library" && !fields.length) return { space, token }
  if (type === "#project" && fields.length === 2 && fields.every(id => ID.test(id))) {
    return { space, token, projectId: fields[0], grant: fields[1] }
  }
  return null
}

export function rememberProject(route) {
  const url = new URL(window.location.href)
  url.hash = route ? "#project" : ""
  if (route) {
    url.searchParams.delete("design")
    url.searchParams.delete("palette")
  }
  history.replaceState(history.state, "", url)
  try {
    // The owner credential lives only in the connected library. Disconnecting
    // must also prevent a tab from re-opening the project after a reload.
    if (route) sessionStorage.setItem(TAB, JSON.stringify({
      cloud: route.cloud, projectId: route.projectId, space: route.space, grant: route.grant,
      token: route.grant ? route.token : undefined,
    }))
    else sessionStorage.removeItem(TAB)
  } catch { /* Reopen the private link when per-tab storage is unavailable. */ }
}

// Called before React mounts. No secret remains in history, asset requests,
// copy actions or exported files.
export function takeProjectRoute() {
  const { hash } = window.location
  if (!projectFragment(hash)) return null
  if (hash === "#project") {
    try {
      const route = JSON.parse(sessionStorage.getItem(TAB))
      const { projectId, cloud, space, grant, token } = route ?? {}
      if (typeof projectId !== "string" || !ID.test(projectId)) return { invalid: true }
      if (cloud === false) return { projectId, cloud }
      if (cloud !== true) return { invalid: true }
      if (grant === undefined) {
        const library = readLibrary()
        if (library && library.space === space) return { ...library, projectId }
      } else if (typeof grant === "string" && ID.test(grant) && validLibrary({ space, token })) {
        return { projectId, cloud, space, grant, token }
      }
    } catch { /* Missing or damaged session storage. */ }
    return { invalid: true }
  }
  const link = parseLink(hash)
  const route = link ? { ...link, cloud: true } : { invalid: true }
  if (link?.projectId) rememberProject(route)
  else rememberProject(null)
  return route
}

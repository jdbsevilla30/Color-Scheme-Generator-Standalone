import { ID, KEY, LIMITS, TOPICS, canEdit, projectSnapshot, same } from "./model.js"

export class ProjectError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

function check(ok, message = "Invalid project data.", status = 400) {
  if (!ok) throw new ProjectError(message, status)
}

function clean(value, max, label) {
  const text = typeof value === "string" ? value.replace(/[\s\p{Cc}]+/gu, " ").trim() : ""
  check(text && text.length <= max, "Enter " + label + " between 1 and " + max + " characters.")
  return text
}

const validId = id => typeof id === "string" && ID.test(id)
const byteLength = data => new TextEncoder().encode(JSON.stringify(data)).length
const denied = () => check(false, "This project is unavailable. Check the link or ask the owner for access.", 403)
const forbidden = () => check(false, "Your link does not allow this action.", 403)
const author = cmd => clean(cmd.author, LIMITS.author, "a display name")
const versionKey = (id, revision) => "version:" + id + ":" + revision
const colors = snapshot => snapshot.design.palette.colors.slice(0, 12)

function snapshotOf(input, cloud) {
  try {
    const data = projectSnapshot(input, cloud)
    check(!cloud || byteLength(data) <= 24576)
    return data
  } catch {
    throw new ProjectError("The design is invalid or too large. Check the palette and website settings.")
  }
}

function folderOf(library, folder) {
  if (!folder && (folder === "" || folder === undefined)) return ""
  check(library.folders.some(item => item.id === folder), "That folder no longer exists.")
  return folder
}

export function projectRole(record, access) {
  if (!record) return null
  if (access.owner) return "owner"
  return record.links.find(link => link.id === access.grant && access.matches(link.digest))?.role ?? null
}

function visible(record, role) {
  const { links, folder, versions, ...project } = record
  return {
    ...project, role,
    ...(canEdit(role) && { versions }),
    ...(role === "owner" && { folder, links: links.map(({ id, role, at }) => ({ id, role, at })) }),
  }
}

async function addVersion(db, record, snapshot, cmd, role, at, label = "", restored = null) {
  const { versions, id } = record
  if (label) check(versions.filter(v => v.label).length < 12, "Remove a version name before pinning another.")
  const revision = ++record.revision
  const info = {
    revision, label, author: author(cmd), role, at, restored,
    colors: colors(snapshot), template: snapshot.design.template,
  }
  record.snapshot = snapshot
  versions.unshift(info)
  await db.put(versionKey(id, revision), snapshot)
  if (versions.length > LIMITS.versions) {
    const [removed] = versions.splice(versions.findLastIndex(item => !item.label), 1)
    await db.delete(versionKey(id, removed.revision))
  }
}

function updateThread(record, cmd, role, at) {
  const { threads, revision } = record
  const thread = threads.find(t => t.id === cmd.thread)
  if (cmd.action === "resolve" || cmd.action === "removeThread") {
    if (!canEdit(role) || (cmd.action === "removeThread" && role !== "owner")) forbidden()
    check(thread, "This comment no longer exists.")
    if (cmd.action === "removeThread") record.threads = threads.filter(t => t !== thread)
    else {
      check(typeof cmd.resolved === "boolean")
      thread.resolved = cmd.resolved
    }
    return
  }
  if (role === "viewer") forbidden()
  check(validId(cmd.id))
  if (threads.some(t => t.messages.some(m => m.id === cmd.id))) return
  check(threads.reduce((count, t) => count + t.messages.length, 0) < LIMITS.comments,
    "Comment limit reached. Ask the owner to remove a thread.")
  const message = { id: cmd.id, text: clean(cmd.text, LIMITS.text, "a comment"), author: author(cmd), role, at }
  if (cmd.action === "reply") {
    check(thread && !thread.resolved, "This thread was resolved or removed.")
    thread.messages.push(message)
  } else {
    check(cmd.base === revision, "The design changed. Review the latest version and post again.", 409)
    const swatch = Number.isInteger(cmd.swatch) ? record.snapshot.design.palette.colors[cmd.swatch] : undefined
    check(typeof cmd.topic === "string" && Object.hasOwn(TOPICS, cmd.topic))
    check(cmd.swatch === undefined || (cmd.topic === "palette" && swatch))
    threads.unshift({
      id: cmd.id, topic: cmd.topic, revision, resolved: false, messages: [message],
      ...(swatch && { swatch, index: cmd.swatch }),
    })
  }
  check(byteLength(threads) <= 60000, "The discussion is full. Ask the owner to remove a thread.")
}

function changeFolder(library, cmd) {
  const folder = library.folders.find(item => item.id === cmd.id)
  check(validId(cmd.id))
  if (cmd.action === "deleteFolder") {
    check(folder, "This folder is already gone.")
    check(!library.projects.some(p => p.folder === cmd.id), "Move the projects out of this folder first.")
    library.folders = library.folders.filter(item => item !== folder)
    return
  }
  const name = clean(cmd.name, LIMITS.name, "a folder name")
  check(!library.folders.some(item => item !== folder && item.name.toLowerCase() === name.toLowerCase()),
    "A folder with that name already exists.")
  if (cmd.action === "newFolder") {
    check(!folder && library.folders.length < LIMITS.folders, "This library has too many folders.")
    library.folders.push({ id: cmd.id, name })
  } else {
    check(folder, "This folder no longer exists.")
    folder.name = name
  }
}

export const directoryActions = ["list", "newFolder", "renameFolder", "deleteFolder"]
const ownerActions = ["rename", "delete", "restore", "issue", "revoke", "unpin"]
const discussionActions = ["comment", "reply", "resolve", "removeThread"]

// Both IndexedDB and the Durable Object execute this operation in one
// transaction. The remote adapter derives access from the credential.
export async function projectAction(db, cmd, access, at = Date.now()) {
  const { action, projectId: id } = cmd
  const directory = () => db.get("directory").then(data => data ?? { projects: [], folders: [] })
  if (directoryActions.includes(action)) {
    if (!access.owner) denied()
    const library = await directory()
    if (action !== "list") {
      changeFolder(library, cmd)
      await db.put("directory", library)
    }
    return { library }
  }
  check(validId(id))
  const key = "project:" + id
  let record = await db.get(key)
  const creating = action === "create"
  if (creating) {
    if (!access.owner) denied()
    check(!record, "That project already exists.", 409)
    record = { id, revision: 0, seq: 0, versions: [], threads: [], links: [] }
  }
  const role = projectRole(record, access)
  if (!role) denied()
  if (ownerActions.includes(action) && role !== "owner") forbidden()
  if (action === "read") return { project: visible(record, role) }
  if (action === "version" || action === "restore") {
    if (!canEdit(role)) forbidden()
    check(record.versions.some(v => v.revision === cmd.revision), "That version is no longer in history.")
    const snapshot = await db.get(versionKey(id, cmd.revision))
    check(snapshot, "That version is unavailable.")
    if (action === "version") return { snapshot }
    check(cmd.base === record.revision, "Another edit arrived. Review the latest version before restoring.", 409)
    await addVersion(db, record, snapshot, cmd, role, at, "", cmd.revision)
  } else if (creating || action === "save" || action === "checkpoint") {
    if (!canEdit(role)) forbidden()
    check(creating || cmd.base === record.revision, "A new version is available.", 409)
    const pin = action === "checkpoint"
    const snapshot = pin ? record.snapshot : snapshotOf(cmd.snapshot, access.cloud)
    if (!pin && !creating && same(record.snapshot, snapshot)) return { project: visible(record, role) }
    const label = pin ? clean(cmd.name, LIMITS.name, "a version name") : ""
    await addVersion(db, record, snapshot, cmd, role, at, label)
  } else if (action === "unpin") {
    const version = record.versions.find(item => item.revision === cmd.revision)
    check(version?.label, "This version has no name.")
    version.label = ""
  } else if (discussionActions.includes(action)) {
    updateThread(record, cmd, role, at)
  } else if (action === "issue" || action === "revoke") {
    check(access.cloud && validId(cmd.id))
    if (action === "revoke") {
      check(record.links.some(link => link.id === cmd.id), "That link is no longer active.")
      record.links = record.links.filter(link => link.id !== cmd.id)
    } else {
      check(["viewer", "commenter", "editor"].includes(cmd.role) && typeof cmd.digest === "string" && KEY.test(cmd.digest))
      check(!record.links.some(link => link.role === cmd.role || link.id === cmd.id), "Revoke the previous link first.", 409)
      record.links.push({ id: cmd.id, role: cmd.role, digest: cmd.digest, at })
    }
  } else if (!["rename", "delete"].includes(action)) {
    throw new ProjectError("Unknown action.")
  }

  let library
  if (creating || ["rename", "delete", "restore", "save", "checkpoint"].includes(action)) {
    library = await directory()
    if (creating || action === "rename") {
      if (creating) check(library.projects.length < LIMITS.projects, "This library is full. Remove a project first.")
      else check(cmd.seq === record.seq, "The project has changed. Reopen Manage project to review it first.", 409)
      record.name = clean(cmd.name, LIMITS.name, "a project name")
      record.folder = folderOf(library, cmd.folder)
    }
    library.projects = library.projects.filter(p => p.id !== id)
    if (action === "delete") {
      check(cmd.seq === record.seq, "This project has changed. Open it and review the latest changes before deleting.", 409)
      for (const version of record.versions) await db.delete(versionKey(id, version.revision))
      await db.delete(key)
      await db.put("directory", library)
      return { library, deleted: true }
    }
    record.updated = at
    library.projects.unshift({
      id, name: record.name, folder: record.folder, updated: at, revision: record.revision,
      colors: colors(record.snapshot), template: record.snapshot.design.template,
    })
    await db.put("directory", library)
  }
  record.seq++
  await db.put(key, record)
  return { project: visible(record, role), ...(action === "rename" && { library }) }
}

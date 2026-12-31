import { canEdit, LIMITS, mergeSnapshots, projectSnapshot, same } from "./model.js"
import { sendCommand, watchProject } from "./storage.js"

const DISPLAY_NAME = "csg-project-name-v1"

export function displayName(role = "owner", scope = "") {
  try {
    const name = localStorage.getItem(DISPLAY_NAME + scope)
    if (name?.trim()) return name.trim().slice(0, LIMITS.author)
  } catch { /* A name is optional when storage is unavailable. */ }
  return role === "owner" ? "Designer" : "Guest"
}

// One queue per open project. A delayed save or notification cannot change
// a different project, or replace edits made while the save was in flight.
export class ProjectConnection {
  constructor(access, record) {
    this.access = access
    this.record = record
    this.draft = record.snapshot
    this.draftKey = ["csg-draft-v1", access.space ?? "local", record.id, access.grant ?? "owner"].join(":")
    this.author = displayName(record.role, this.draftKey)
    this.queue = Promise.resolve()
    this.timer = null
    this.retry = null
    this.retryCount = 0
    this.pendingSince = 0
    this.onUpdate = () => {}
    this.stopWatching = () => {}
    this.presence = 0
    this.saving = false
    this.error = ""
    this.conflict = false
    this.denied = false
    this.closed = false
    this.replacement = 0
    this.reading = false
    if (canEdit(record.role)) this.recover()
  }

  get dirty() { return !same(this.draft, this.record.snapshot) }

  setAuthor(value) {
    this.author = value.trim().slice(0, LIMITS.author)
    try { localStorage.setItem(DISPLAY_NAME + this.draftKey, this.author) }
    catch { /* Keep the display name in memory for this visit. */ }
    this.onUpdate()
  }

  get status() {
    if (this.conflict) return "Review changes"
    if (this.error) return this.dirty ? "Changes pending" : "Reconnecting…"
    if (this.saving || this.dirty) return "Saving…"
    if (!this.access.cloud) return "Saved locally"
    return canEdit(this.record.role) ? "Saved to cloud" : "Cloud project"
  }

  recover() {
    try {
      const pending = JSON.parse(sessionStorage.getItem(this.draftKey))
      if (!pending) return
      const base = projectSnapshot(pending.base, this.access.cloud)
      const local = projectSnapshot(pending.local, this.access.cloud)
      const merged = mergeSnapshots(base, local, this.record.snapshot, this.access.cloud)
      this.conflict = !merged
      if (!merged) this.conflictBase = base
      this.draft = merged ?? local
    } catch { /* A malformed draft cannot replace the saved project. */ }
  }

  retain() {
    try {
      if (this.dirty || this.saving) sessionStorage.setItem(this.draftKey, JSON.stringify({
        base: this.conflict ? this.conflictBase ?? this.record.snapshot : this.record.snapshot,
        local: this.draft,
      }))
      else sessionStorage.removeItem(this.draftKey)
    } catch { /* beforeunload still warns about unsaved changes. */ }
  }

  start(onUpdate) {
    this.closed = false
    this.onUpdate = onUpdate
    const refresh = () => this.refresh()
    const warn = event => {
      if (!this.dirty && !this.saving) return
      event.preventDefault()
      event.returnValue = true
    }
    const visibility = () => {
      if (document.hidden) this.flush().catch(() => {})
      else refresh()
    }
    window.addEventListener("beforeunload", warn)
    window.addEventListener("online", refresh)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", visibility)
    this.stopWatching = watchProject(this.access, seq => this.refresh(seq), count => {
      this.presence = count
      this.onUpdate()
    })
    if (this.dirty && !this.conflict) this.schedule()
    return () => {
      this.closed = true
      this.stopWatching()
      clearTimeout(this.timer)
      clearTimeout(this.retry)
      this.onUpdate = () => {}
      window.removeEventListener("beforeunload", warn)
      window.removeEventListener("online", refresh)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", visibility)
    }
  }

  serialize(task) {
    const next = this.queue.then(task)
    this.queue = next.catch(() => {})
    return next
  }

  async request(command) {
    if (this.closed || this.denied) throw new Error("Project closed.")
    try {
      const response = await sendCommand(this.access, {
        author: this.author, ...command, projectId: this.record.id,
      })
      clearTimeout(this.retry)
      this.retryCount = 0
      this.error = ""
      return response
    } catch (error) {
      if (error.status === 403) {
        this.denied = true
        this.stopWatching()
        clearTimeout(this.retry)
      } else if (error.status === 429 || error.status >= 500) {
        this.error = error.message
        this.reconnect()
      }
      this.onUpdate()
      throw error
    }
  }

  reconnect() {
    clearTimeout(this.retry)
    if (this.closed || this.denied) return
    this.retry = setTimeout(() => this.refresh(), Math.min(30000, 1500 * 2 ** this.retryCount++))
  }

  accept(next, ownSave = false) {
    if (this.closed || this.denied || next.seq < this.record.seq) return
    const previous = this.record
    this.record = next
    if (!ownSave && next.revision > previous.revision) {
      const candidate = this.conflict ? null : mergeSnapshots(previous.snapshot, this.draft, next.snapshot, this.access.cloud)
      if (candidate) {
        if (!same(candidate, this.draft)) {
          this.draft = candidate
          this.replacement++
        }
      } else {
        if (!this.conflict) this.conflictBase = previous.snapshot
        this.conflict = true
      }
    }
    this.retain()
    this.onUpdate()
  }

  refresh(seq = undefined) {
    if (this.closed || this.denied || seq && seq <= this.record.seq) return
    if (this.reading) {
      this.readAgain = true
      return
    }
    this.reading = true
    this.serialize(async () => {
      try {
        const result = await this.request({ action: "read" })
        this.accept(result.project)
        if (this.dirty && !this.conflict) await this.save()
      } finally {
        this.reading = false
        if (this.readAgain) {
          this.readAgain = false
          this.refresh()
        }
      }
    }).catch(() => {})
  }

  edit(session) {
    if (this.closed || this.denied || !canEdit(this.record.role)) return
    const draft = projectSnapshot(session, this.access.cloud)
    if (same(this.draft, draft)) return
    this.draft = draft
    this.retain()
    this.onUpdate()
    if (!this.conflict) this.schedule()
  }

  schedule() {
    this.pendingSince ||= Date.now()
    clearTimeout(this.timer)
    const debounce = this.access.cloud ? 450 : 300
    this.timer = setTimeout(() => this.flush().catch(() => {}), Math.min(debounce, this.pendingSince + 2000 - Date.now()))
  }

  async save() {
    if (this.conflict) throw new Error("Review conflicting edits before continuing.")
    if (!this.dirty || this.closed) return
    this.saving = true
    this.onUpdate()
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await this.request({ action: "save", base: this.record.revision, snapshot: this.draft })
          this.accept(result.project, true)
          return
        } catch (error) {
          if (error.status !== 409) throw error
          const current = await this.request({ action: "read" })
          this.accept(current.project)
          if (this.conflict || !this.dirty) return
        }
      }
      this.schedule()
    } catch (error) {
      this.error = error.message
      throw error
    } finally {
      this.saving = false
      this.retain()
      this.onUpdate()
    }
  }

  flush() {
    clearTimeout(this.timer)
    this.pendingSince = 0
    return this.serialize(async () => {
      await this.save()
      if (this.conflict || this.dirty) throw new Error("Wait for changes to sync or review your edits before continuing.")
    })
  }

  resolve(keepMine) {
    this.conflict = false
    this.conflictBase = null
    if (!keepMine) {
      this.draft = this.record.snapshot
      this.replacement++
    }
    this.retain()
    this.onUpdate()
    return this.flush()
  }

  run(command) {
    const reviewed = this.replacement
    return this.serialize(async () => {
      if (command.action !== "version") await this.save()
      if (this.conflict) throw new Error("Review conflicting edits before continuing.")
      if (this.dirty && command.action !== "version") throw new Error("Wait for changes to sync and try again.")
      if (command.action === "comment" && reviewed !== this.replacement) {
        throw new Error("The design changed. Review the latest version and post again.")
      }
      try {
        const response = await this.request({ base: this.record.revision, ...command })
        if (response.project) this.accept(response.project)
        return response
      } catch (error) {
        if (error.status === 409) this.refresh()
        throw error
      }
    })
  }
}

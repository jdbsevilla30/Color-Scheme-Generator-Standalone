import { useState } from "react"
import { Check, Cloud, FolderOpen, History, MessageSquare, Monitor, Pencil, Share2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LIMITS, ROLES } from "./model"

export function ProjectBar({ workspace }) {
  const { current, setPanel, exit } = workspace
  const { record, access, conflict, error, presence } = current
  const [notice, setNotice] = useState("")
  const [name, setName] = useState(null)
  const owned = record.role === "owner"
  const count = record.threads.filter(thread => !thread.resolved).length
  const Storage = access.cloud ? Cloud : Monitor

  async function resolve(keep) {
    setNotice("")
    try { await current.resolve(keep) } catch (e) { setNotice(e.message) }
  }

  return <section className="project-bar" aria-label="Current project">
    <div className="project-bar-main">
      <div className="project-title">
        <span className="project-kicker"><Storage /> {access.cloud ? "Cloud" : "This device"} · {ROLES[record.role]}
          {presence > 0 && " · " + presence + " online"}
          {access.cloud && <button className="project-author" aria-label="Edit display name"
            title="Edit display name" onClick={() => setName(current.author)}>{current.author}<Pencil /></button>}
        </span>
        {name !== null && <form className="project-actions" onSubmit={event => {
          event.preventDefault()
          if (!name.trim()) return
          current.setAuthor(name)
          setName(null)
        }}>
          <Input aria-label="Display name for edits and comments" autoFocus value={name} maxLength={LIMITS.author}
            required onChange={event => setName(event.target.value)} />
          <Button size="compact" type="submit" disabled={!name.trim()}>Save name</Button>
          <Button size="compact" variant="ghost" type="button" onClick={() => setName(null)}>Cancel</Button>
        </form>}
        <h1>{record.name}</h1>
        <span className="project-sync" role="status">
          {!error && !conflict && !current.dirty && !current.saving && <Check />}
          {current.status} · Version {record.revision}
        </span>
      </div>
      <div className="project-actions">
        <Button variant="outline" size="compact" onClick={() => setPanel("History")}><History /> History</Button>
        <Button variant="outline" size="compact" onClick={() => setPanel("Comments")} aria-label="Comments">
          <MessageSquare /> Comments{count > 0 && <span className="project-count">{count}</span>}
        </Button>
        {owned && <Button size="compact" onClick={() => setPanel("Share")}><Share2 /> Share project</Button>}
        <Button size="icon" variant="ghost" title="Close project" aria-label="Close project" onClick={exit}><X /></Button>
      </div>
    </div>
    {conflict ? <div className="project-warning" role="alert">
      <strong>Two people changed the same setting.</strong>
      <p>The editor still shows your edits. Use the latest version, save your own copy, or replace the latest design with this one. History keeps both saved versions.</p>
      <div className="project-actions">
        <Button size="compact" variant="outline" onClick={() => resolve(false)}>Use latest</Button>
        <Button size="compact" variant="outline" onClick={() => setPanel("Copy")}><FolderOpen /> Save a copy</Button>
        <Button size="compact" onClick={() => resolve(true)}>Keep my design</Button>
      </div>
    </div> : error && <div className="project-warning" role="alert">
      {error} {current.dirty && "Keep this tab open or save a local copy."}
      <div className="project-actions">
        <Button variant="outline" size="compact" onClick={() => current.refresh()}>Retry sync</Button>
        {current.dirty && <Button size="compact" onClick={() => setPanel("Copy")}>Save a copy</Button>}
      </div>
    </div>}
    {notice && !error && <p role="alert" className="field-error">{notice}</p>}
  </section>
}

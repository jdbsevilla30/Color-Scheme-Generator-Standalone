import { useRef, useState } from "react"
import { Check, Cloud, FolderOpen, History, MessageSquare, Monitor, Pencil, Share2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TEMPLATES } from "@/design/contract"
import { LIMITS, ROLES, same } from "./model"

function DesignDifferences({ current }) {
  const mine = current.draft.design
  const latest = current.record.snapshot.design
  const differences = []
  if (mine.template !== latest.template) differences.push(["Template", TEMPLATES[mine.template], TEMPLATES[latest.template]])
  if (mine.viewport !== latest.viewport) differences.push(["Viewport", mine.viewport, latest.viewport])
  const colors = mine.palette.colors
  const saved = latest.palette.colors
  if (colors.length !== saved.length) differences.push(["Palette size", colors.length, saved.length])
  else colors.forEach((color, index) => {
    if (color !== saved[index]) differences.push(["Color " + (index + 1), color, saved[index]])
  })
  const sections = {
    content: "Text", typography: "Typography", appearance: "Style", media: "Media",
    themes: "Theme colors", elementColors: "Element colors", palette: "Palette",
  }
  const other = Object.keys(sections).filter(key => !same(mine[key], latest[key])).map(key => sections[key])
  if (!same(current.draft.tools.gradient, current.record.snapshot.tools.gradient)) other.push("Gradient")
  return <>
    {differences.length > 0 && <table className="project-differences">
      <caption className="sr-only">Differences between your design and the latest version</caption>
      <thead><tr><th>Setting</th><th>Your design</th><th>Latest version</th></tr></thead>
      <tbody>{differences.slice(0, 5).map(([label, local, remote]) =>
        <tr key={label}><th scope="row">{label}</th><td>{local}</td><td>{remote}</td></tr>)}</tbody>
    </table>}
    {differences.length > 5 && <p>{differences.length - 5} more colors differ.</p>}
    {other.length > 0 && <p>Changed sections · {other.join(", ")}</p>}
  </>
}

export function ProjectBar({ workspace }) {
  const { current, setPanel, exit } = workspace
  const { record, access, conflict, error, presence } = current
  const [notice, setNotice] = useState("")
  const [name, setName] = useState(null)
  const recovery = useRef(null)
  const sync = useRef(null)
  const author = useRef(null)
  const owned = record.role === "owner"
  const count = record.threads.filter(thread => !thread.resolved).length
  const Storage = access.cloud ? Cloud : Monitor

  async function resolve(keep) {
    setNotice("")
    sync.current.focus({ preventScroll: true })
    try { await current.resolve(keep) } catch (e) { setNotice(e.message) }
  }

  function closeName() {
    setName(null)
    author.current.focus()
  }

  return <section className="project-bar" aria-label="Current project">
    <div className="project-bar-main">
      <div className="project-title">
        <span className="project-kicker"><Storage /> {access.cloud ? "Cloud" : "This device"} · {ROLES[record.role]}
          {presence > 0 && " · " + presence + " online"}
          {access.cloud && <button ref={author} className="project-author" aria-label={current.author + ", edit display name"}
            title="Edit display name" onClick={() => setName(current.author)}>{current.author}<Pencil /></button>}
        </span>
        {name !== null && <form className="project-actions" onSubmit={event => {
          event.preventDefault()
          if (!name.trim()) return
          current.setAuthor(name)
          closeName()
        }}>
          <Input aria-label="Display name for edits and comments" autoFocus value={name} maxLength={LIMITS.author}
            required onChange={event => setName(event.target.value)} />
          <Button size="compact" type="submit" disabled={!name.trim()}>Save name</Button>
          <Button size="compact" variant="ghost" type="button" onClick={closeName}>Cancel</Button>
        </form>}
        <h1>{record.name}</h1>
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
    <div className="project-sync" ref={sync} tabIndex={-1} data-pending={Boolean(conflict || error || current.dirty || current.saving)}>
      <span role="status">
        {!error && !conflict && !current.dirty && !current.saving && <Check />}
        {current.status} · Version {record.revision}
      </span>
      {(conflict || error) && <button className="project-text-action" onClick={() => {
        recovery.current.focus({ preventScroll: true })
        recovery.current.scrollIntoView({ block: "start" })
      }}>{conflict ? "Compare edits" : "Sync options"}</button>}
    </div>
    {conflict ? <div className="project-warning" ref={recovery} tabIndex={-1} role="alert">
      <strong>Two people changed the same setting.</strong>
      <DesignDifferences current={current} />
      <p><strong>Use latest</strong> discards your unsaved edits. <strong>Save a copy</strong> keeps them on this device. <strong>Keep my design</strong> replaces the entire latest design, including other changes. The previous version stays in History.</p>
      <div className="project-actions">
        <Button size="compact" variant="outline" onClick={() => resolve(false)}>Use latest</Button>
        <Button size="compact" variant="outline" onClick={() => setPanel("Copy")}><FolderOpen /> Save a copy</Button>
        <Button size="compact" onClick={() => resolve(true)}>Keep my design</Button>
      </div>
    </div> : error && <div className="project-warning" ref={recovery} tabIndex={-1} role="alert">
      {error} {current.dirty && "Keep this tab open or save a local copy."}
      <div className="project-actions">
        <Button variant="outline" size="compact" onClick={() => {
          sync.current.focus({ preventScroll: true })
          current.refresh()
        }}>Retry sync</Button>
        {current.dirty && <Button size="compact" onClick={() => setPanel("Copy")}>Save a copy</Button>}
      </div>
    </div>}
    {notice && !error && <p role="alert" className="field-error">{notice}</p>}
  </section>
}

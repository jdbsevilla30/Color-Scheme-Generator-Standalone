import { useRef, useState } from "react"
import { ArrowLeft, Bookmark, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TEMPLATES } from "@/design/contract"
import { LIMITS, ROLES } from "./model"
import { ProjectPreview, Stamp, Strip } from "./preview"

function label(info) {
  return info.label || (info.restored ? "Restored version " + info.restored : info.revision === 1 ? "Project created" : "Autosave")
}

export function VersionHistory({ current }) {
  const { record } = current
  const [title, setTitle] = useState("")
  const checkpoint = useRef(null)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(null)
  const owner = record.role === "owner"

  async function run(command, done) {
    setBusy(true)
    setError("")
    setNotice("")
    try { done(await current.run(command)) } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  function save(event) {
    event.preventDefault()
    run({ action: "checkpoint", name: title }, () => {
      setTitle("")
      setNotice("Named version saved.")
      if (document.activeElement === document.body || checkpoint.current?.form?.contains(document.activeElement)) {
        checkpoint.current?.focus()
      }
    })
  }

  function restore() {
    run({ action: "restore", revision: selected.version.revision, base: selected.base }, result => {
      setNotice("Restored version " + selected.version.revision + " as version " + result.project.revision + ".")
      setSelected(null)
    })
  }

  const changed = selected && selected.base !== record.revision
  return <div className="project-history">
    {selected ? <>
      <Button size="compact" variant="ghost" onClick={() => { setSelected(null); setError("") }}><ArrowLeft /> All versions</Button>
      <div>
        <h3>{label(selected.version)}</h3>
        <p className="subtle">Version {selected.version.revision} · {selected.version.author} ({ROLES[selected.version.role]}) · <Stamp at={selected.version.at} /></p>
      </div>
      <Strip colors={selected.snapshot.design.palette.colors} />
      <ProjectPreview snapshot={selected.snapshot} />
      {changed && <p role="alert" className="field-error">The project changed. Go back to all versions and review the new version first.</p>}
      {owner && selected.version.revision !== record.revision && <>
        <p className="subtle">Restoring creates a new version. Version {record.revision} and the discussion stay in the project.</p>
        <Button disabled={busy || changed} onClick={restore}><RotateCcw /> Restore version {selected.version.revision}</Button>
      </>}
    </> : <>
      <form onSubmit={save} className="version-form">
        <div className="field">
          <label htmlFor="checkpoint-name">Version name</label>
          <Input ref={checkpoint} id="checkpoint-name" value={title} placeholder="Before review" maxLength={LIMITS.name}
            onChange={event => setTitle(event.target.value)} required />
        </div>
        <Button disabled={busy || !title.trim()} type="submit"><Bookmark /> Save version</Button>
      </form>
      <p className="subtle">Keep up to {LIMITS.versions} versions. Give a version a name to pin it. {owner ? "Only you can restore earlier versions." : "Ask the owner to restore a version."}</p>
      {notice && <p role="status" className="project-ok">{notice}</p>}
      <ol className="project-versions" aria-label="Design versions">
        {record.versions.map(version => <li key={version.revision}>
          <button className="version-row" disabled={busy}
            onClick={() => run({ action: "version", revision: version.revision }, ({ snapshot }) =>
              setSelected({ snapshot, version, base: record.revision }))}>
            <Strip colors={version.colors} decorative />
            <span>
              <span className="sr-only">Preview version {version.revision} </span>
              <strong>{version.label && <Bookmark size={13} />} {label(version)}</strong>
              <span className="subtle">{version.author} ({ROLES[version.role]}) · <Stamp at={version.at} /> · {TEMPLATES[version.template]}</span>
            </span>
            <span className="project-revision">{version.revision === record.revision && "Current · "}v{version.revision}</span>
          </button>
          {owner && version.label && <Button size="compact" variant="ghost" disabled={busy}
            onClick={() => run({ action: "unpin", revision: version.revision }, () => setNotice("Name removed. This version can now expire."))}>Unpin</Button>}
        </li>)}
      </ol>
    </>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>
}

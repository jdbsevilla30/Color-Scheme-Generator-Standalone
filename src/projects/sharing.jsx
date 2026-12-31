import { useState } from "react"
import { Copy, Eye, Link2, MessageSquare, Pencil, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { invitation, projectLink } from "./links"
import { designShareUrl } from "@/design/sharing"
import { previewDesign, randomId, ROLES } from "./model"
import { cloudAvailable } from "./storage"

/** @type {Array<[string, typeof Eye, string]>} */
const options = [
  ["viewer", Eye, "View the website, palette and comments."],
  ["commenter", MessageSquare, "View the project, post feedback and reply."],
  ["editor", Pencil, "Edit the design, save versions and resolve comments."],
]

export function LinkField({ url, label, action = "Copy link" }) {
  const [copied, setCopied] = useState("")
  return <div className="project-link">
    <div className="project-link-controls">
      <Input aria-label={label} className="hex" value={url} onFocus={event => event.target.select()} readOnly />
      <Button variant="outline" size="compact" onClick={async event => {
        const field = event.currentTarget.parentElement.querySelector("input")
        try {
          await navigator.clipboard.writeText(url)
          setCopied("Link copied.")
        } catch {
          field.focus()
          field.select()
          setCopied("Link selected. Copy it from the field.")
        }
      }}><Copy /> {action}</Button>
    </div>
    {copied && <p role="status" className="subtle">{copied}</p>}
  </div>
}

export function CloudSettings({ workspace }) {
  const [reveal, show] = useState(false)
  const [forget, confirm] = useState(false)
  const { library, current } = workspace
  if (!library) return <p className="subtle">Save your first cloud project to get a private link for your devices.</p>
  return <div className="project-cloud-settings">
    <div className="project-between">
      <h3>Private library link</h3>
      <Button variant="outline" size="compact" onClick={() => { show(!reveal); confirm(false) }}>
        <ShieldCheck /> {reveal ? "Hide private link" : "Show private link"}
      </Button>
    </div>
    <p className="subtle">Open this link on your other devices to sync all cloud folders and projects. Save it somewhere safe before clearing browser data.</p>
    {reveal && <>
      <strong>Anyone with this link has full owner access. Use Share project to invite others.</strong>
      <LinkField url={projectLink(location.href, library)} label="Private library link" />
      {!current?.access.cloud && (forget ? <div className="project-actions">
        <p>Keep a copy of the link. Disconnecting removes access from this browser and keeps the library online.</p>
        <Button size="compact" variant="outline" onClick={() => confirm(false)}>Cancel</Button>
        <Button size="compact" onClick={() => { workspace.disconnect(); confirm(false) }}>Disconnect this browser</Button>
      </div> : <Button size="compact" variant="ghost" onClick={() => confirm(true)}>Disconnect library</Button>)}
    </>}
  </div>
}

function PreviewLink({ snapshot }) {
  const { media } = snapshot.design
  let url
  try { url = designShareUrl(previewDesign(snapshot), location.href) }
  catch (error) { return <p className="field-error" role="alert">{error.message}</p> }
  return <>
    <p className="subtle">A preview link shares a snapshot of the website. Future edits and project history stay private.</p>
    {(media?.logoUpload || media?.imageUpload) &&
      <p className="subtle">Uploaded images and their descriptions stay on this device. The preview uses preset artwork.</p>}
    <LinkField key={url} label="Preview snapshot link" action="Copy preview link" url={url} />
  </>
}

export function Sharing({ workspace }) {
  const { current, setPanel } = workspace
  const { access, record } = current
  const [selected, setSelected] = useState(null)
  const [revoking, setRevoking] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  async function showLink(role, existing) {
    setBusy(true)
    setNotice("")
    setError("")
    setRevoking("")
    try {
      const grant = existing?.id ?? randomId()
      const { token, digest } = await invitation(access, record.id, grant)
      if (!existing) await current.run({ action: "issue", role, id: grant, digest })
      setSelected({ grant, url: projectLink(location.href, { space: access.space, token, projectId: record.id, grant }) })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function revoke(id) {
    setBusy(true)
    setError("")
    try {
      await current.run({ action: "revoke", id })
      setRevoking("")
      setSelected(null)
      setNotice("Link revoked. Anyone using it has lost access.")
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  if (!access.cloud) return <div className="project-cloud-settings">
    <h3>Saved on this device</h3>
    <PreviewLink snapshot={current.draft} />
    {cloudAvailable ? <>
      <p className="subtle">Save a separate cloud copy to invite collaborators. This project stays on your device.</p>
      <Button onClick={() => setPanel("Publish")}>Save cloud copy</Button>
    </> : <p className="subtle">Cloud collaboration needs the live editor.</p>}
  </div>

  return <div className="project-sharing">
    <p className="subtle">Anyone with a link can use its permissions until you revoke it. Only the owner can manage access, delete the project or restore versions.</p>
    {options.map(([role, Icon, description]) => {
      const link = record.links.find(item => item.role === role)
      const title = ROLES[role]
      return <section key={role} className="project-share-row" aria-label={title + " access"}>
        <div className="project-share-heading">
          <Icon size={18} aria-hidden="true" />
          <div>
            <h3>{title}{link && <span className="project-kicker">Active</span>}</h3>
            <p className="subtle">{description}</p>
          </div>
          <Button variant="outline" size="compact" disabled={busy} onClick={() => showLink(role, link)}
            aria-label={(link ? "Show link for " : "Create link for ") + role}><Link2 />{link ? "Show link" : "Create link"}</Button>
        </div>
        {link && selected?.grant === link.id && <LinkField key={link.id} label={title + " link"} url={selected.url} />}
        {link && (revoking === link.id ? <>
          <p>Disconnect everyone using this {role} link?</p>
          <div className="project-actions">
            <Button variant="outline" size="compact" disabled={busy} onClick={() => setRevoking("")}>Cancel</Button>
            <Button size="compact" disabled={busy} onClick={() => revoke(link.id)}>Confirm revoke</Button>
          </div>
        </> : <button className="project-text-action" disabled={busy} onClick={() => setRevoking(link.id)}>Revoke {role} link</button>)}
      </section>
    })}
    {notice && <p role="status" className="project-ok">{notice}</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
  </div>
}

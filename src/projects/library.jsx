import { useEffect, useState } from "react"
import { Cloud, Folder, FolderOpen, FolderPlus, Layers, Monitor, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { TEMPLATES } from "@/design/contract"
import { displayName } from "./connection"
import { LIMITS, projectSnapshot, randomId, STARTER_PALETTE } from "./model"
import { cloudAvailable, observeLocal, sendCommand } from "./storage"
import { Stamp, Strip } from "./preview"
import { CloudSettings } from "./sharing"

const emptyLibrary = { projects: [], folders: [] }
const device = { cloud: false }

export function Library({ workspace, session, live }) {
  const { panel, current, library: credentials, connect, open, leave, setPanel } = workspace
  const copying = panel === "Copy"
  const publishing = panel === "Publish"
  const [cloud, setCloud] = useState(Boolean(!copying && (publishing || panel === "Cloud" || current?.access.cloud && current?.record.role === "owner")))
  const [library, setLibrary] = useState(emptyLibrary)
  const [folder, setFolder] = useState("*")
  const [query, setQuery] = useState("")
  /** @typedef {{kind: string, name: string, folder?: string, id?: string, seq?: number, source?: string}} LibraryForm */
  const [form, setForm] = useState(/** @returns {LibraryForm | null} */ () => {
    if (!copying && !publishing) return null
    return { kind: "create", name: (current.record.name + (copying ? " copy" : "")).slice(0, LIMITS.name), folder: "", source: "current" }
  })
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [manage, toggleManage] = useState(false)
  const [retry, reload] = useState(0)
  const access = cloud ? credentials : device

  useEffect(() => {
    let cancelled = false
    let token = 0
    async function refresh() {
      if (document.hidden) return
      const request = ++token
      try {
        const next = access ? (await sendCommand(access, { action: "list" })).library : emptyLibrary
        if (!cancelled && token === request) setLibrary(next)
      } catch (e) {
        if (!cancelled && token === request) setError(e.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    refresh()
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    const stop = !cloud && observeLocal(refresh)
    const interval = cloud && access ? setInterval(refresh, 12000) : null
    return () => {
      cancelled = true
      if (stop) stop()
      clearInterval(interval)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [access, cloud, retry])

  function switchLibrary(next) {
    setNotice("")
    setError("")
    setLibrary(emptyLibrary)
    setLoading(true)
    setCloud(next)
    setFolder("*")
    setQuery("")
    toggleManage(false)
  }

  function begin(next) {
    setNotice("")
    setError("")
    setForm(next)
  }

  function cancel() {
    if (publishing) setPanel("Share")
    else if (copying) setPanel("")
    else begin(null)
  }

  async function run(action) {
    if (busy) return
    setError("")
    setNotice("")
    setBusy(true)
    try { await action() } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  const projects = library.projects.filter(item => (folder === "*" || item.folder === folder) &&
    item.name.toLowerCase().includes(query.toLowerCase().trim()))
  const folderName = library.folders.find(item => item.id === folder)?.name
  const selected = cloud === Boolean(current?.access.cloud) && current?.record.role === "owner" ? current.record.id : null

  async function manageProject(item) {
    const projectAccess = { ...access, projectId: item.id }
    if (item.id === selected) await current.flush()
    const { project } = await sendCommand(projectAccess, { action: "read", projectId: item.id })
    begin({ kind: "rename", name: project.name, folder: project.folder, id: project.id, seq: project.seq })
  }

  async function submit() {
    if (form.kind === "create") {
      const projectId = randomId()
      const next = { ...(access ?? await connect()), projectId }
      const snapshot = projectSnapshot(form.source === "starter"
        ? { design: { version: 1, palette: STARTER_PALETTE } } : session, Boolean(cloud))
      if (current && !copying) await current.flush()
      const response = await sendCommand(next, {
        action: "create", projectId, author: displayName(), name: form.name, folder: form.folder, snapshot,
      })
      await open(next, response.project, copying)
      if (publishing) setPanel("Share")
      return
    }
    const command = {
      action: form.kind, name: form.name, folder: form.folder,
      projectId: form.id, id: form.id, seq: form.seq,
    }
    const active = selected === form.id
    const result = active ? await current.run(command) : await sendCommand(access ?? await connect(), command)
    if (active && result.deleted) { leave(); return }
    setLibrary(result.library)
    if (form.kind === "newFolder") setFolder(form.id)
    if (form.kind === "deleteFolder" || form.kind === "rename") setFolder("*")
    setForm(null)
    setQuery("")
    setNotice(({ rename: "Project updated.", delete: "Project deleted.", newFolder: "Folder created.",
      renameFolder: "Folder renamed.", deleteFolder: "Folder deleted." })[form.kind])
  }

  const folderForm = form?.kind.endsWith("Folder")
  const deleting = form?.kind.startsWith("delete")
  const heading = form && ({
    create: copying ? "Save a local copy" : publishing ? "Save cloud copy" : "New project",
    rename: "Manage project", newFolder: "New folder", renameFolder: "Manage folder",
    delete: "Delete project?", deleteFolder: "Delete folder?",
  })[form.kind]
  const messages = <>
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p className="project-ok" role="status">{notice}</p>}
  </>
  if (form) return <form className="project-form" onSubmit={e => { e.preventDefault(); run(submit) }}>
    <h3>{heading}</h3>
    {deleting ? <p>This permanently deletes <strong>{form.name}</strong>{!folderForm && ", all its versions, feedback and access links"}. This cannot be undone.</p> : <>
      <div className="field">
        <label htmlFor="project-name">{folderForm ? "Folder name" : "Project name"}</label>
        <Input id="project-name" autoFocus autoComplete="off" required maxLength={LIMITS.name} value={form.name}
          placeholder={folderForm ? "Client work" : "Spring collection"} onChange={e => setForm({ ...form, name: e.target.value })} />
      </div>
      {!folderForm && <div className="project-form-row">
        {form.kind === "create" && !copying && !publishing && <div className="field">
          <label htmlFor="project-source">Start with</label>
          <NativeSelect id="project-source" value={form.source} onChange={e => setForm({ ...form, source: e.target.value })}>
            <option value="current" disabled={!session}>Current design</option>
            <option value="starter">Starter palette</option>
          </NativeSelect>
        </div>}
        <div className="field">
          <label htmlFor="project-destination">Folder</label>
          <NativeSelect id="project-destination" value={form.folder} onChange={e => setForm({ ...form, folder: e.target.value })}>
            <option value="">Unfiled</option>
            {library.folders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </div>
      </div>}
      {form.kind === "create" && <>
        <Strip colors={form.source === "starter" ? STARTER_PALETTE.colors : session.design.palette.colors} />
        <p className="subtle">{cloud
          ? "Save this design to your private cloud library. Uploaded images and their descriptions stay on this device. Cloud projects use the selected presets."
          : "This project and its history will be stored in this browser. Clearing site data removes local projects."}</p>
      </>}
      {cloud && !credentials && <p className="subtle">This creates a private cloud library. After saving, open Sync devices to keep a recovery link.</p>}
    </>}
    {messages}
    <div className="project-actions">
      <Button type="submit" size="compact" className={deleting ? "project-danger" : undefined}
        disabled={busy || !form.name.trim()}>{deleting ? "Confirm delete" : form.kind === "create" ? "Create project"
          : form.kind === "newFolder" ? "Create folder" : "Save changes"}</Button>
      <Button type="button" variant="outline" size="compact" disabled={busy} onClick={cancel}>Cancel</Button>
      {(form.kind === "rename" || form.kind === "renameFolder") &&
        <Button type="button" size="compact" variant="ghost" className="text-destructive" disabled={busy}
          onClick={() => begin({ ...form, kind: folderForm ? "deleteFolder" : "delete",
            name: (folderForm ? library.folders : library.projects).find(item => item.id === form.id)?.name ?? form.name })}>
          <Trash2 /> {folderForm ? "Delete folder" : "Delete project"}
        </Button>}
    </div>
  </form>

  function filterButton(id, name, Icon, count) {
    return <button type="button" className="project-folder" aria-pressed={folder === id}
      onClick={() => { setFolder(id); setQuery(""); setNotice("") }}>
      <Icon size={16} /><span>{name}</span><small>{count}</small>
    </button>
  }

  return <div className="project-library">
    <div className="project-between">
      <div className="project-switch" role="group" aria-label="Project location">
        <button aria-pressed={!cloud} disabled={busy} onClick={() => !cloud || switchLibrary(false)}><Monitor size={15} /> This device</button>
        <button aria-pressed={Boolean(cloud)} disabled={busy} onClick={() => cloud || switchLibrary(true)}><Cloud size={15} /> Cloud</button>
      </div>
      {(!cloud || cloudAvailable) && <div className="project-actions">
        {cloud && credentials && <Button variant="outline" size="compact" onClick={() => toggleManage(!manage)}>Sync devices</Button>}
        <Button size="compact" disabled={busy || loading} onClick={() => begin({
          kind: "create", name: "", folder: folderName ? folder : "", source: session ? "current" : "starter",
        })}><Plus /> New project</Button>
      </div>}
    </div>
    {live && <p className="subtle">Your live preview will pause while another project is open.</p>}
    {cloud && !cloudAvailable ? <p className="subtle">Cloud projects need the live build of the editor. This device still supports local projects, comments and version history.</p> : <>
      {cloud && manage && <CloudSettings workspace={workspace} />}
      {messages}
      {error && <button className="project-text-action" onClick={() => { setError(""); reload(n => n + 1) }}>Retry</button>}
      <div className="project-browser">
        <div className="project-folders">
          {filterButton("*", "All projects", Layers, library.projects.length)}
          {filterButton("", "Unfiled", FolderOpen, library.projects.filter(p => !p.folder).length)}
          {library.folders.map(item => <div className="project-folder-row" key={item.id}>
            {filterButton(item.id, item.name, Folder, library.projects.filter(p => p.folder === item.id).length)}
            <Button size="icon" variant="ghost" aria-label={"Manage folder " + item.name} title="Manage folder"
              onClick={() => begin({ ...item, kind: "renameFolder" })}><Pencil /></Button>
          </div>)}
          <Button variant="ghost" size="compact" disabled={busy || loading} onClick={() => begin({ kind: "newFolder", name: "", id: randomId() })}>
            <FolderPlus /> New folder
          </Button>
        </div>
        <div className="project-results">
          <div className="project-search">
            <Search size={16} />
            <Input type="search" aria-label="Search projects" placeholder="Search projects" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          {loading ? <p className="subtle" role="status">Opening library…</p> : projects.length ?
            <ul aria-label="Project list">
              {projects.map(item => <li key={item.id} className="project-item">
                <button className="project-entry" disabled={busy} aria-label={"Open project " + item.name}
                  onClick={() => item.id === selected ? setPanel("") : run(() => open({ ...access, projectId: item.id }))}>
                  <Strip colors={item.colors} />
                  <span>
                    <strong>{item.name}{item.id === selected && <small>Open</small>}</strong>
                    <span className="subtle">{TEMPLATES[item.template]} · <Stamp at={item.updated} /></span>
                  </span>
                </button>
                <Button size="icon" title="Manage project" aria-label={"Manage project " + item.name} disabled={busy}
                  variant="ghost" onClick={() => run(() => manageProject(item))}><Pencil /></Button>
              </li>)}
            </ul> : <div className="project-empty">
              <FolderOpen aria-hidden="true" />
              <h3>{query ? "No matching projects" : folder !== "*" ? "This folder is empty" : cloud ? "Start a cloud project" : "Save your first project"}</h3>
              <p>{query ? "Try a different name." : cloud ? "Work together with project links and sync edits across devices."
                : "Use New project to save the open design or start with the original palette."}</p>
            </div>}
        </div>
      </div>
    </>}
  </div>
}

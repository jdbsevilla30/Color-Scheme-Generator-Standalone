import { useEffect, useReducer, useState } from "react"
import { FolderOpen, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/theme-toggle"
import { CloudProject } from "./context"
import { canEdit, ROLES } from "./model"
import { makeLibrary, observeLibrary, projectFragment, readLibrary, rememberLibrary, rememberProject } from "./links"
import { ProjectConnection } from "./connection"
import { sendCommand } from "./storage"
import { ProjectDialog } from "./dialog"
import { ProjectPreview, Strip } from "./preview"
import { Comments } from "./comments"
import "./projects.css"

function Gate({ title, message = "", retry = null, connect = null, back }) {
  return (
    <main className="project-gate">
      <FolderOpen aria-hidden="true" size={28} />
      <h1>{title}</h1>
      <p className="subtle" role="status">{message}</p>
      <div className="project-actions">
        {connect && <Button onClick={connect}>Connect library</Button>}
        {retry && <Button onClick={retry}>Retry</Button>}
        <Button variant="outline" onClick={back}>Return to editor</Button>
      </div>
    </main>
  )
}

function Review({ workspace }) {
  const { current, exit } = workspace
  const { record, error } = current
  return <>
    <header className="site-header">
      <div className="shell header-inner">
        <span className="brand">Project review</span>
        <div className="header-actions">
          <ThemeToggle />
          <Button variant="ghost" aria-label="Close project" size="icon" onClick={exit}><X /></Button>
        </div>
      </div>
    </header>
    <main className="shell review-page">
      <div className="review-heading">
        <div>
          <h1>{record.name}</h1>
          <p className="subtle">{ROLES[record.role]} · Version {record.revision}
            {current.presence > 0 && " · " + current.presence + " online"}</p>
        </div>
        {error && <p role="alert">{error} <Button variant="outline" onClick={() => current.refresh()}>Retry</Button></p>}
      </div>
      <div className="review-grid">
        <div className="review-design">
          <Strip colors={record.snapshot.design.palette.colors} />
          <ProjectPreview snapshot={record.snapshot} />
        </div>
        <aside className="review-notes" aria-label="Feedback">
          <h2>Comments</h2>
          <Comments current={current} />
        </aside>
      </div>
    </main>
  </>
}

export function ProjectWorkspace({ Editor, route }) {
  const [current, setCurrent] = useState(null)
  const [library, setLibrary] = useState(readLibrary)
  const [panel, setPanel] = useState("")
  const [startup, setStartup] = useState(route)
  const [failure, setFailure] = useState("")
  const [attempt, retry] = useReducer(n => n + 1, 0)
  const [, redraw] = useReducer(n => n + 1, 0)

  useEffect(() => {
    if (!current) return
    return current.start(redraw)
  }, [current])

  useEffect(() => observeLibrary(next => {
    setLibrary(next)
    const active = current?.access ?? startup
    if (active?.projectId && active.cloud && !active.grant && active.token !== next?.token) {
      rememberProject(null)
      setPanel("")
      setCurrent(null)
      setStartup({ invalid: true })
    }
  }), [current, startup])

  useEffect(() => {
    if (!startup?.projectId) return
    let ignore = false
    setFailure("")
    sendCommand(startup, { action: "read", projectId: startup.projectId }).then(result => {
      if (ignore) return
      setCurrent(new ProjectConnection(startup, result.project))
      setStartup(null)
    }).catch(error => { if (!ignore) setFailure(error.message) })
    return () => { ignore = true }
  }, [startup, attempt])

  useEffect(() => {
    function changed() {
      if (projectFragment(window.location.hash)) window.location.reload()
    }
    window.addEventListener("hashchange", changed)
    return () => window.removeEventListener("hashchange", changed)
  }, [])

  function leave() {
    rememberProject(null)
    setStartup(null)
    setFailure("")
    setPanel("")
    setCurrent(null)
    window.scrollTo(0, 0)
  }

  async function exit() {
    if (current && !current.denied) {
      try { await current.flush() } catch { return }
    }
    leave()
  }

  async function open(access, record = null, savedCopy = false) {
    if (current && !current.denied && !savedCopy) await current.flush()
    const next = record ?? (await sendCommand(access, { action: "read", projectId: access.projectId })).project
    if (savedCopy && current) {
      try { sessionStorage.removeItem(current.draftKey) } catch { /* The local copy is already durable. */ }
    }
    rememberProject(access)
    setCurrent(new ProjectConnection(access, next))
    setPanel("")
    window.scrollTo(0, 0)
  }

  async function connect(link) {
    const credentials = link ?? makeLibrary()
    const access = { space: credentials.space, token: credentials.token, cloud: true }
    await sendCommand(access, { action: link ? "list" : "initialize" })
    if (!rememberLibrary(access)) throw new Error("Allow storage in this browser to keep access to your cloud library.")
    setLibrary(access)
    return access
  }

  function disconnect() {
    if (!rememberLibrary(null)) throw new Error("Check browser storage and retry.")
    setLibrary(null)
  }

  if (current?.denied || startup?.invalid) return <Gate title="Project unavailable"
    message="Check the link or ask the owner for a new one." back={leave} />
  if (startup?.projectId) return <Gate title={failure ? "Couldn’t open project" : "Opening project…"}
    message={failure} retry={failure && retry} back={leave} />
  if (startup) return <Gate title="Connect this cloud library?"
    message={failure || (library && library.space !== startup.space
      ? "This will replace the library on this device. Save your existing private library link before switching."
      : "This private link gives this browser full access to the library and all of its cloud projects. Only connect on a trusted device.")}
    connect={async () => {
      try {
        await connect(startup)
        setStartup(null)
        setFailure("")
        setPanel("Cloud")
      } catch (error) { setFailure(error.message) }
    }} back={leave} />

  const workspace = { current, library, panel, setPanel, exit, leave, open, connect, disconnect }
  if (current && !canEdit(current.record.role)) return <Review workspace={workspace} />
  return <CloudProject.Provider value={Boolean(current?.access.cloud)}>
    <Editor key={current?.draftKey ?? "personal"} workspace={workspace} />
  </CloudProject.Provider>
}

export function ProjectMenu({ workspace, session, live = false }) {
  const { panel, setPanel } = workspace
  return <>
    <Button className="projects-trigger" variant="ghost" aria-label="Projects" title="Projects"
      aria-haspopup="dialog" aria-expanded={Boolean(panel)} onClick={() => setPanel("Projects")}>
      <FolderOpen /><span>Projects</span>
    </Button>
    {panel && <ProjectDialog workspace={workspace} session={session} live={live} />}
  </>
}

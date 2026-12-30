import { useEffect, useRef } from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { VersionHistory } from "./history"
import { Comments } from "./comments"
import { Sharing } from "./sharing"
import { Library } from "./library"

export function ProjectDialog({ workspace, session, live }) {
  const { panel, current, setPanel } = workspace
  const opener = useRef(document.activeElement)
  const sections = ["Projects", "History", "Comments"]
  if (current?.record.role === "owner") sections.push("Share")
  const page = sections.includes(panel) ? panel : "Projects"
  const title = current ? current.record.name : "Projects"
  const content = useRef(null)

  useEffect(() => {
    if (current && !current.conflict && !current.error) current.flush().catch(() => {})
    content.current?.scrollTo(0, 0)
  }, [panel, current])

  return <Dialog open onOpenChange={value => { if (!value) setPanel("") }}>
    <DialogContent ref={content} className="project-dialog" closeLabel="Close projects" onOpenAutoFocus={event => {
      // Focusing the icon-only close button opens its tooltip and consumes
      // the first Escape when the dialog was opened from the keyboard.
      const start = content.current?.querySelector('button[aria-pressed="true"]')
      if (start) {
        event.preventDefault()
        start.focus({ preventScroll: true })
      }
    }} onCloseAutoFocus={event => {
      event.preventDefault()
      const target = opener.current
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true })
      else {
        const trigger = document.querySelector(".projects-trigger")
        if (trigger instanceof HTMLElement) trigger.focus()
      }
    }}>
      <DialogTitle className="project-dialog-heading">{title}</DialogTitle>
      <DialogDescription className="subtle">
        {current ? (current.access.cloud ? "Cloud" : "This device") + " · Version " + current.record.revision
          : "Organize designs, keep versions and invite collaborators."}
      </DialogDescription>
      {current && <nav className="project-nav" aria-label="Project tools">
        {sections.map(name => <button key={name} aria-pressed={page === name}
          onClick={() => setPanel(name)}>{name}</button>)}
      </nav>}
      {current?.error && <p className="field-error" role="alert">{current.error}</p>}
      {page === "Projects" && <Library key={panel} workspace={workspace} session={session} live={live} />}
      {page === "History" && <VersionHistory current={current} />}
      {page === "Comments" && <Comments current={current} />}
      {page === "Share" && <Sharing workspace={workspace} />}
    </DialogContent>
  </Dialog>
}

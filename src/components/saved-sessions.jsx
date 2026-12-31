import { useLayoutEffect, useRef, useState } from "react"
import { Check, FolderClock, Plus, Save, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { TEMPLATES } from "@/design/contract"
import { SESSION_LIMIT, loadSessions, removeSession } from "@/lib/sessions"

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

function SessionPreview({ design }) {
  const { palette: { colors }, template, viewport } = design
  return (
    <>
      <div className="history-strip" role="img" aria-label={colors.join(", ")}>
        {colors.map((color, i) => <i key={i} style={{ background: color }} />)}
      </div>
      <p className="subtle wrap-anywhere">{design.content?.siteName?.trim() && <strong>{design.content.siteName} · </strong>}{TEMPLATES[template]} · {viewport[0].toUpperCase() + viewport.slice(1)} · {colors.length} {colors.length === 1 ? "color" : "colors"}</p>
    </>
  )
}

export function SavedSessions({ session, saved, onSave, onOpen, live }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [notice, setNotice] = useState("")
  const confirmButton = useRef(null)
  const newButton = useRef(null)

  useLayoutEffect(() => {
    if (!open) return
    const refresh = () => setEntries(loadSessions())
    refresh()
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [open, saved])

  function deleteEntry(id) {
    const row = confirmButton.current.closest("li")
    const neighbor = row.nextElementSibling ?? row.previousElementSibling
    const nextFocus = neighbor?.querySelector("button") ?? newButton.current
    setNotice(removeSession(id) ? "Session deleted." : "Couldn't delete this session.")
    setEntries(loadSessions())
    setDeleting(null)
    nextFocus.focus()
  }

  const current = saved && entries.find(entry => entry.id === saved.id && entry.savedAt === saved.savedAt)
  const finished = current && saved.finished
  const previous = entries.filter(entry => entry !== current)
  return (
    <Dialog open={open} onOpenChange={next => {
      setOpen(next)
      setNotice("")
      setDeleting(null)
    }}>
      <DialogTrigger asChild>
        <Button type="button" className="sessions-trigger" variant="ghost" aria-label="Saved sessions" title="Saved sessions"><FolderClock /> <span>Sessions</span></Button>
      </DialogTrigger>
      <DialogContent closeLabel="Close saved sessions">
        <DialogTitle asChild><h2 className="pr-10">Saved sessions</h2></DialogTitle>
        <DialogDescription className="subtle">
          Restore your whole workspace, including website edits, images and color tools. This browser automatically saves your last {SESSION_LIMIT} sessions.
        </DialogDescription>
        {live && <p className="subtle" role="status">Live sharing is on. Starting or restoring a session will show that design to your viewers. End live sharing first to work privately.</p>}
        <div className="session-current">
          <div className="session-heading">
            <h3>Current session</h3>
            {current && <span className="session-saved"><Check aria-hidden="true" /> Saved locally</span>}
          </div>
          {session && <SessionPreview design={session.design} />}
          {saved === null && <p className="field-error">Storage is blocked or full. Export your design before leaving.</p>}
          {saved && !current && <p className="subtle">The saved version changed elsewhere. Save this session to keep it.</p>}
          <div className="session-actions">
            <Button type="button" size="compact" disabled={!session} aria-disabled={finished} onClick={finished ? undefined : onSave}><Save /> Save session</Button>
            <DialogClose asChild>
              <Button ref={newButton} type="button" size="compact" variant="outline" onClick={() => onOpen()}><Plus /> New session</Button>
            </DialogClose>
          </div>
          {finished && <p className="subtle" role="status">Session saved. Your next edit will start a new session.</p>}
          <p className="subtle empty:hidden" role="status">{notice}</p>
        </div>
        <h3 className="field-label">Previous sessions</h3>
        {previous.length === 0 ? <p className="subtle">Saved designs appear here when you start another session.</p> : (
          <ul className="history-list" aria-label="Previous sessions">
            {previous.map((entry, index) => (
              <li className="session-entry" key={entry.id}>
                <div className="session-heading">
                  <time dateTime={new Date(entry.savedAt).toISOString()}>{dateFormat.format(entry.savedAt)}</time>
                  <div className="session-actions">
                    {deleting === entry.id ? <>
                      <Button type="button" autoFocus size="compact" variant="ghost" onClick={() => {
                        confirmButton.current.focus()
                        setDeleting(null)
                      }}>Cancel</Button>
                      <Button ref={confirmButton} type="button" size="compact" variant="outline" className="text-destructive" onClick={() => deleteEntry(entry.id)}>Delete</Button>
                    </> : <>
                      <DialogClose asChild>
                        <Button type="button" variant="outline" size="compact" aria-label={`Restore session ${index + 1}`}
                          onClick={() => onOpen(entry)}>Restore</Button>
                      </DialogClose>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Delete session ${index + 1}`} onClick={() => setDeleting(entry.id)}>
                        <Trash2 />
                      </Button>
                    </>}
                  </div>
                </div>
                <SessionPreview design={entry.design} />
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

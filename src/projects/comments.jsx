import { useRef, useState } from "react"
import { Check, MessageSquare, Reply, RotateCcw, Send, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { LIMITS, ROLES, TOPICS, canEdit, randomId } from "./model"
import { Stamp } from "./preview"

function Thread({ thread, role, onReply, onAction, busy }) {
  const [deleting, setDeleting] = useState(false)
  const { id, topic, swatch, index, revision, messages, resolved } = thread
  return <li className="project-thread">
    <div className="project-between">
      <strong className="project-topic">
        {swatch ? <><i style={{ background: swatch }} />Swatch {index + 1} · {swatch}</> : TOPICS[topic]}
        <span className="subtle">v{revision}</span>
      </strong>
      {resolved && <span className="project-kicker"><Check /> Resolved</span>}
    </div>
    {messages.map((message, i) => <div className={i ? "project-message is-reply" : "project-message"} key={message.id}>
      <p><strong>{message.author}</strong> <span className="subtle">{ROLES[message.role]} · <Stamp at={message.at} /></span></p>
      <p>{message.text}</p>
    </div>)}
    <div className="project-actions">
      {!resolved && role !== "viewer" && <Button size="compact" variant="ghost" onClick={() => onReply(thread)}><Reply /> Reply</Button>}
      {canEdit(role) && <Button size="compact" variant="ghost" disabled={busy}
        onClick={() => onAction({ action: "resolve", thread: id, resolved: !resolved })}>
        {resolved ? <><RotateCcw /> Reopen</> : <><Check /> Resolve</>}
      </Button>}
      {role === "owner" && (deleting ? <>
        <Button variant="outline" size="compact" disabled={busy} onClick={() => setDeleting(false)}>Cancel</Button>
        <Button variant="outline" className="text-destructive" size="compact" disabled={busy}
          onClick={() => onAction({ action: "removeThread", thread: id })}>Delete thread</Button>
      </> : <Button variant="ghost" size="icon" aria-label="Delete comment thread" title="Delete thread" onClick={() => setDeleting(true)}><Trash2 /></Button>)}
    </div>
  </li>
}

export function Comments({ current }) {
  const { record } = current
  const { threads, role } = record
  const [name, setName] = useState(current.author)
  const [text, setText] = useState("")
  const comment = useRef(null)
  const [target, setTarget] = useState("design")
  const [reviewed, setReviewed] = useState(null)
  const [responding, setResponding] = useState(null)
  const [resolved, setResolved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const active = threads.filter(t => !t.resolved)
  const selected = resolved ? threads.filter(t => t.resolved) : active
  const original = responding?.messages[0]
  // An editor may open Comments while the visible draft is still saving.
  // Acknowledging that save changes its revision, not what they reviewed.
  const colors = current.draft.design.palette.colors
  const stale = !responding && target.startsWith("color-") && colors[Number(target.slice(6))] === undefined
  const updated = !responding && reviewed !== null && reviewed !== current.replacement

  async function act(command) {
    if (busy) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await current.run(command)
      if (command.action === "comment" || command.action === "reply") {
        current.setAuthor(name)
        setResponding(null)
        setText("")
        setTarget("design")
        setReviewed(null)
        setResolved(false)
        setNotice(command.action === "reply" ? "Reply added." : "Comment added.")
        if (document.activeElement === document.body || comment.current?.form?.contains(document.activeElement)) {
          comment.current?.focus()
        }
      } else if (command.action === "resolve") {
        setResolved(false)
        setNotice(command.resolved ? "Thread resolved." : "Thread reopened.")
      } else setNotice("Thread removed.")
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  function post(event) {
    event.preventDefault()
    if (stale || updated) return
    const destination = target.startsWith("color-") ? { topic: "palette", swatch: Number(target.slice(6)) } : { topic: target }
    act({
      ...(responding ? { action: "reply", thread: responding.id } : { action: "comment", ...destination }),
      id: randomId(), text, author: name,
    })
  }

  function reply(thread) {
    setResponding(thread)
    const input = comment.current
    input?.focus()
    input?.scrollIntoView({ block: "nearest" })
  }

  return <div className="project-comments">
    {role === "viewer" ? <p className="subtle">You can read feedback. Ask the owner for a comment link to join the discussion.</p>
      : <form onSubmit={post} className="project-compose">
        <div className="project-form-row">
          <div className="field">
            <label htmlFor="project-author">Display name</label>
            <Input id="project-author" required maxLength={LIMITS.author} value={name} onChange={e => setName(e.target.value)} />
          </div>
          {!responding && <div className="field">
            <label htmlFor="project-topic">Comment on</label>
            <NativeSelect id="project-topic" value={target} onChange={e => {
              setTarget(e.target.value)
              setReviewed(current.replacement)
              setError("")
            }}>
              {stale && <option disabled value={target}>Swatch removed</option>}
              {Object.entries(TOPICS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              <optgroup label="Swatches">
                {colors.map((color, i) => <option key={i} value={"color-" + i}>{i + 1} · {color}</option>)}
              </optgroup>
            </NativeSelect>
          </div>}
        </div>
        {original && <div className="project-reply-to">Replying to {original.author} · {original.text}</div>}
        <label className="sr-only" htmlFor="project-comment">{original ? "Reply" : "Comment"}</label>
        <textarea ref={comment} id="project-comment" value={text} rows={3} maxLength={LIMITS.text} required
          onChange={e => {
            setText(e.target.value)
            if (!responding && reviewed === null) setReviewed(current.replacement)
            if (!e.target.value && target === "design") setReviewed(null)
          }} placeholder={original ? "Write a reply…" : "What would you change?"} />
        {stale && <p className="field-error">Choose a swatch in the current palette.</p>}
        {updated && !stale && <div role="status" className="project-between">
          <p className="subtle">The design changed while you were writing. Review the new version before posting.</p>
          <Button type="button" size="compact" variant="outline" onClick={() => {
            setReviewed(current.replacement)
            setError("")
          }}>Use version {record.revision}</Button>
        </div>}
        <div className="project-between">
          <span className="subtle">Visible to everyone with access</span>
          <div className="project-actions">
            {original && <Button type="button" variant="ghost" size="compact" onClick={() => setResponding(null)}>Cancel</Button>}
            <Button type="submit" size="compact" disabled={busy || !text.trim() || !name.trim() || stale || updated}>
              <Send />{original ? "Post reply" : "Post comment"}
            </Button>
          </div>
        </div>
      </form>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <p role="status" className="subtle empty:hidden">{notice}</p>
    <div className="project-switch" role="group" aria-label="Comment status">
      <button aria-pressed={!resolved} onClick={() => setResolved(false)}>Open ({active.length})</button>
      <button aria-pressed={resolved} onClick={() => setResolved(true)}>Resolved ({threads.length - active.length})</button>
    </div>
    {selected.length ? <ul className="project-discussion" aria-label="Comment threads">
      {selected.map(thread => <Thread key={thread.id} thread={thread} role={role} onAction={act} onReply={reply} busy={busy} />)}
    </ul> : <div className="project-empty">
      <MessageSquare aria-hidden="true" />
      <p>{resolved ? "No resolved comments." : "No open comments."}</p>
    </div>}
  </div>
}

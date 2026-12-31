import { useLayoutEffect, useRef, useState } from "react"
import { Check, Lock, LockOpen, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tooltip } from "@/components/ui/tooltip"
import { normalizeHex } from "@/lib/palette"

export function Swatch({ color, index, locked, canDelete, onCopy, onLock, onEdit, onDelete }) {
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState(null)
  const editor = useRef(null)
  const editButton = useRef(null)
  const original = useRef(color)
  const editing = draft !== null
  const number = index + 1
  const lockLabel = `${locked ? "Unlock" : "Lock"} color ${number}`
  const editLabel = `Edit color ${number}`
  const deleteLabel = `Delete color ${number}`

  useLayoutEffect(() => {
    if (editing) editor.current.select()
  }, [editing])

  function finishEditing(event) {
    event.preventDefault()
    const hex = normalizeHex(draft)
    if (hex && hex !== color && original.current !== color) {
      original.current = color
      setError("Now " + color + ". Save again to replace it, or press Escape to keep it.")
      editor.current.focus()
      return
    }
    const message = hex ? onEdit(index, hex) : "Enter 3 or 6 hex digits."
    if (message) {
      setError(message)
      editor.current.focus()
      return
    }
    closeEditor()
  }

  function closeEditor() {
    setDraft(null)
    setError(null)
    editButton.current.focus()
  }

  return (
    <li className="swatch">
      <Tooltip label={`Copy ${color}`}>
        <button type="button" className="swatch-copy" aria-label={`Copy color ${number}: ${color}`} onClick={() => onCopy(color, color)}>
          <span className="swatch-fill" style={{ backgroundColor: color }} />
          <span className="swatch-footer"><span className="hex">{color}</span></span>
        </button>
      </Tooltip>
      <div className="swatch-actions">
        <Tooltip label={editLabel}>
          <Button ref={editButton} type="button" className="swatch-action" variant="ghost" size="icon" data-swatch-edit aria-label={editLabel} aria-expanded={editing} onClick={() => {
            if (editing) closeEditor()
            else {
              original.current = color
              setDraft(color)
            }
          }}><Pencil /></Button>
        </Tooltip>
        <Tooltip label={locked ? "Unlock for generation and import" : "Keep during generation and import"}>
          <Button type="button" className="swatch-action" variant="ghost" size="icon" aria-label={lockLabel}
            aria-description="A lock keeps this color during generation and image import. You can still edit or delete it."
            aria-pressed={locked} onClick={() => onLock(index)}>
            {locked ? <Lock /> : <LockOpen />}
          </Button>
        </Tooltip>
        <Tooltip label={deleteLabel}>
          <Button type="button" className="swatch-action text-destructive" variant="ghost" size="icon" data-swatch-delete
            aria-label={deleteLabel} disabled={!canDelete} onClick={() => onDelete(index)}><Trash2 /></Button>
        </Tooltip>
      </div>

      {editing && (
        <form className="swatch-editor" onSubmit={finishEditing} onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            closeEditor()
          }
        }}>
          <Input ref={editor} className="hex" aria-label={`Hex for color ${number}`} aria-invalid={Boolean(error)} aria-describedby={error ? `color-error-${index}` : undefined} value={draft} spellCheck={false} autoComplete="off" onChange={(event) => {
            setDraft(event.target.value)
            setError(null)
          }} />
          <Tooltip label={`Save color ${number}`}>
            <Button type="submit" className="swatch-action" variant="outline" size="icon" aria-label={`Save color ${number}`}><Check /></Button>
          </Tooltip>
          {error && <p className="field-error" id={`color-error-${index}`} role="alert">{error}</p>}
        </form>
      )}
    </li>
  )
}

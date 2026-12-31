import { useId, useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { DEFAULT_SEED, MAX_PALETTE_SIZE, normalizeHex } from "@/lib/palette"
import { ROLE_LABELS } from "@/lib/preview"

export function CustomColor({ colorCount, onAdd, assignRole = false }) {
  const [open, setOpen] = useState(false)
  const [hex, setHex] = useState(DEFAULT_SEED)
  const [picker, setPicker] = useState(DEFAULT_SEED)
  const [error, setError] = useState(null)
  const id = useId()
  const title = assignRole ? "Add custom role color" : "Add custom color"
  const full = colorCount >= MAX_PALETTE_SIZE

  function changeHex(value) {
    setHex(value)
    setError(null)
    const color = normalizeHex(value)
    if (color) setPicker(color)
  }

  function submit(event) {
    event.preventDefault()
    const color = normalizeHex(hex)
    const role = assignRole ? event.currentTarget.elements.role.value : undefined
    const message = color ? onAdd(color, role) : "Enter 3 or 6 hex digits."
    if (message) {
      setError(message)
      event.currentTarget.elements.hex.focus()
      return
    }
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) {
        setHex(DEFAULT_SEED)
        setPicker(DEFAULT_SEED)
        setError(null)
      }
      setOpen(next)
    }}>
      <DialogTrigger asChild>
        <Button className={assignRole ? "role-action" : undefined} type="button" variant="outline" size={assignRole ? "compact" : "default"}
          aria-disabled={full} title={full ? `Palette limit reached (${MAX_PALETTE_SIZE} colors)` : undefined}
          onClick={(event) => { if (full) event.preventDefault() }}>
          <Plus /> {title}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel="Close custom color">
        <DialogTitle asChild><h2 className="pr-10">{title}</h2></DialogTitle>
        <DialogDescription className="subtle">
          {assignRole ? "Add a locked swatch to the palette and assign it to a color role." : "New swatches are locked to keep their color when you regenerate."}
        </DialogDescription>
        <form className="mt-4 grid gap-3" onSubmit={submit}>
          {assignRole && <div className="field">
            <label htmlFor={id + "-role"}>Color role</label>
            <NativeSelect id={id + "-role"} name="role" defaultValue="accent">
              {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </NativeSelect>
          </div>}
          <div className="field">
            <label htmlFor={id + "-hex"}>Hex color</label>
            <div className="seed-control">
              <Input type="color" value={picker.toLowerCase()} aria-label="Pick a custom color" onChange={(event) => changeHex(event.target.value.toUpperCase())} />
              <Input id={id + "-hex"} data-dialog-focus name="hex" value={hex} spellCheck={false} autoComplete="off"
                aria-invalid={Boolean(error)} aria-describedby={error ? id + "-error" : undefined} onChange={(event) => changeHex(event.target.value)} />
            </div>
            {error && <p className="field-error" id={id + "-error"} role="alert">{error}</p>}
          </div>
          <Button className="justify-self-start" type="submit" disabled={full}>Add color</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

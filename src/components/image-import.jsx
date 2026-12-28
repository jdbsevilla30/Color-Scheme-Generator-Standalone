import { useRef, useState } from "react"
import { ImagePlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { IMAGE_ACCEPT, extractImageColors } from "@/lib/image-colors"

export function ImageImport({ unlocked, onSeed, onApply }) {
  const [colors, setColors] = useState([])
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState(null)
  const selection = useRef(0)
  const canApply = unlocked > 0 && colors.length >= unlocked

  async function load(file) {
    if (!file) return
    const current = ++selection.current
    setColors([])
    setStatus({ text: "Extracting colors…" })
    try {
      const extracted = await extractImageColors(file, unlocked)
      if (current !== selection.current) return
      setColors(extracted)
      setStatus({ text: `Found ${extracted.length} ${extracted.length === 1 ? "color" : "colors"}.` })
    } catch (error) {
      if (current === selection.current) setStatus({ text: error.message, kind: "error" })
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button className="image-trigger" variant="outline" type="button"><ImagePlus /> Import image</Button>
      </DialogTrigger>
      <DialogContent closeLabel="Close image import">
        <DialogTitle asChild><h2 className="pr-10">Extract colors from an image</h2></DialogTitle>
        <DialogDescription className="subtle">Choose a file or drop it below. Your image stays on this device.</DialogDescription>
        <div className="image-drop" data-dragging={dragging} onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }} onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }} onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          load(event.dataTransfer.files[0])
        }}>
          <div className="field">
            <label htmlFor="image-file">Image file</label>
            <Input id="image-file" className="image-file" type="file" accept={IMAGE_ACCEPT} onChange={(event) => {
              load(event.target.files[0])
              event.target.value = ""
            }} />
          </div>
        </div>
        <p className="status" data-kind={status?.kind} role="status">{status?.text}</p>
        {colors.length > 0 && (
          <>
            <p className="field-label">Use a color as the seed</p>
            <ul className="image-colors">
              {colors.map((color) => (
                <li key={color}>
                  <DialogClose asChild>
                    <Button type="button" variant="outline" className="hex" aria-label={`Use ${color} as seed`} onClick={() => onSeed(color)}>
                      <i aria-hidden="true" style={{ background: color }} />{color}
                    </Button>
                  </DialogClose>
                </li>
              ))}
            </ul>
            <DialogClose asChild>
              <Button type="button" disabled={!canApply} onClick={() => onApply(colors)}>Fill unlocked slots</Button>
            </DialogClose>
            {!canApply && <p className="subtle">{unlocked ? `This palette needs ${unlocked} extracted colors to fill its unlocked slots.` : "Unlock a color before applying image colors."}</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

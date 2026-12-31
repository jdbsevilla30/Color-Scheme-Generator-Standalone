import { useId, useLayoutEffect, useState } from "react"
import { Check, Link2, RotateCcw } from "lucide-react"
import { Popover, RadioGroup } from "radix-ui"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tooltip } from "@/components/ui/tooltip"
import { formatRatio } from "@/lib/contrast"
import { normalizeHex } from "@/lib/palette"
import { buttonTextColor, contrastRatio } from "@/lib/preview"

const placements = { page: "page", hero: "hero", button: "buttons", card: "cards" }

function ColorEditor({ id, title, color, source, canReset, colors, sample, onChange, onDone, onClearPlacement, note }) {
  const [draft, setDraft] = useState(null)
  const [invalid, setInvalid] = useState(false)
  const linked = typeof source === "number"
  const fallback = color ?? "#000000"

  function choose(value) {
    setDraft(null)
    setInvalid(false)
    onChange(value)
  }

  function commit() {
    if (draft === null) return true
    const hex = normalizeHex(draft)
    if (!hex) {
      setInvalid(true)
      return false
    }
    choose(hex)
    return true
  }

  return (
    <form className="element-color-editor" onSubmit={event => {
      event.preventDefault()
      if (commit()) onDone()
      else {
        const hex = document.getElementById(id + "-hex")
        hex?.focus({ preventScroll: true })
        requestAnimationFrame(() => hex?.closest(".field")?.scrollIntoView({ block: "nearest" }))
      }
    }}>
      <div className="element-color-fields">
        <div className="element-color-title">
          <h4 id={id}>{title}</h4>
          <span className="subtle" aria-live="polite">
            {linked ? "Swatch " + (source + 1) : source ? "Custom" : color ? "Inherited" : "Off"}
          </span>
        </div>
        <div className="field">
          <span className="field-label" id={id + "-palette"}>Link to a palette color</span>
          <RadioGroup.Root className="element-palette" aria-labelledby={id + "-palette"}
            value={linked ? String(source) : ""} onValueChange={value => choose(Number(value))}>
            {colors.map((hex, index) => {
              const label = `Swatch ${index + 1}, ${hex}`
              return (
                <Tooltip key={index} label={label}>
                  <RadioGroup.Item value={String(index)} aria-label={label} style={{ background: hex, color: buttonTextColor(hex) }}>
                    <RadioGroup.Indicator><Check size={18} /></RadioGroup.Indicator>
                  </RadioGroup.Item>
                </Tooltip>
              )
            })}
          </RadioGroup.Root>
        </div>
        <div className="field">
          <div className="element-hex-label">
            <label className="field-label" htmlFor={id + "-hex"}>Custom HEX</label>
            {sample && <span className="element-contrast">
              <span aria-hidden="true" style={{ color: sample[0], background: sample[1] }}>Aa</span>
              <span className="sr-only">Text contrast </span>{formatRatio(contrastRatio(...sample))}
            </span>}
          </div>
          <div className="seed-control">
            <Input type="color" aria-label="Pick a custom color" value={fallback.toLowerCase()}
              onChange={event => choose(event.target.value.toUpperCase())} />
            <Input id={id + "-hex"} name="hex" value={draft ?? color ?? ""} placeholder="#000000"
              autoComplete="off" spellCheck={false} aria-invalid={invalid} aria-describedby={invalid ? id + "-error" : undefined}
              onChange={event => {
                const text = event.target.value
                setDraft(text)
                setInvalid(false)
                const hex = normalizeHex(text)
                if (hex && text.trim().replace(/^#/, "").length === 6) onChange(hex)
              }} onBlur={event => {
                // Let the action finish before validation moves the buttons.
                if (!event.relatedTarget?.closest?.(".element-color-actions")) commit()
              }} />
          </div>
          {invalid && <p className="field-error" id={id + "-error"} role="alert">Enter 3 or 6 hex digits.</p>}
        </div>
        {note && <p className="subtle">{note}</p>}
        {onClearPlacement && <div className="gradient-reminder">
          <p className="subtle">A gradient covers this fill. You can keep the gradient in Color tools for later.</p>
          <Button type="button" variant="outline" size="compact" onClick={onClearPlacement}>Use solid color</Button>
        </div>}
      </div>
      <div className="element-color-actions">
        <Button type="button" variant="ghost" size="compact" disabled={!canReset}
          onClick={() => choose(undefined)}><RotateCcw /> Reset color</Button>
        <Button type="submit" size="compact">Close picker</Button>
      </div>
    </form>
  )
}

export function WebsiteColor({ field, label, design, color, compact, onChange, onClearPlacement, onPreviewHover, note, sample }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const source = design.elementColors?.[field]
  const canReset = source !== undefined || (field === "imageOverlay" && design.media?.overlayOpacity !== undefined)
  const linked = typeof source === "number"
  const title = label + " color"
  const covered = design.gradient && design.gradient.target === placements[field]
  const description = linked ? "Linked to swatch " + (source + 1) : source ? "Custom" : color ? "Inherited" : "Off"

  // Touch and keyboard users can preview the hover state without a pointer.
  useLayoutEffect(() => {
    if (field !== "buttonHover" || !open) return
    onPreviewHover(true)
    return () => onPreviewHover(false)
  }, [field, open, onPreviewHover])

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip label={[title, color, description].filter(Boolean).join(" · ")}>
        <Popover.Trigger asChild>
          <Button type="button" variant="outline" size={compact ? "icon" : "default"}
            className="element-color" aria-label={title} data-compact={compact || undefined} data-color-field={field}>
            <i aria-hidden="true" data-empty={!color || undefined} style={color ? { background: color, color: buttonTextColor(color) } : undefined}>
              {source !== undefined && (linked ? <Link2 /> : <Check />)}
            </i>
            {!compact && <span>{label}</span>}
          </Button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content className="element-popover" aria-labelledby={id} align="end" sideOffset={6} collisionPadding={12}>
          <ColorEditor {...{ id, title, color, source, canReset, note, sample, onChange }} colors={design.palette.colors}
            onClearPlacement={covered ? onClearPlacement : undefined} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

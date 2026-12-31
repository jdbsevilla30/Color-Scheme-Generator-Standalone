import { Tabs } from "radix-ui"
import { Accessibility, Blend, ChevronDown, Copy, Download, Plus, SwatchBook } from "lucide-react"
import { AccessibilityTools } from "@/components/accessibility-tools"
import { GradientEditor } from "@/components/gradient-editor"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { NativeSelect } from "@/components/ui/native-select"
import { downloadFile } from "@/design/browser"
import { DEFAULT_TOOLS } from "@/lib/sessions"
import { MAX_PALETTE_SIZE } from "@/lib/palette"
import { buttonTextColor } from "@/lib/preview"
import { formatShades, shadeScale } from "@/lib/shades"
import { defaultGradient } from "@/lib/gradients"

/** @type {[string, string, import("lucide-react").LucideIcon][]} */
const TABS = [
  ["shades", "Shades", SwatchBook],
  ["gradients", "Gradients", Blend],
  ["accessibility", "Accessibility", Accessibility],
]

export function ColorTools({ design, tools, liveGradientRef, onChange, preview, onPreviewChange, onFix, onAdd, copy, feedback }) {
  const { colors, roles } = design.palette

  return (
    <section className="color-tools" id="color-tools" aria-labelledby="tools-title">
      <Tabs.Root value={tools.tab} onValueChange={tab => onChange({ tab })}>
        <div className="section-header">
          <h2 id="tools-title" tabIndex={-1}>Color tools</h2>
          <Tabs.List className="tool-tabs" aria-label="Color tools">
            {TABS.map(([value, label, Icon]) => (
              <Tabs.Trigger key={value} value={value} data-tool={value}><Icon aria-hidden="true" /> {label}</Tabs.Trigger>
            ))}
          </Tabs.List>
        </div>
        <div className="tool-surface">
          <Tabs.Content value="shades">
            <Shades colors={colors} index={tools.shadeIndex ?? roles.accent} copy={copy}
              onChange={shadeIndex => onChange({ shadeIndex })} onAdd={onAdd} />
          </Tabs.Content>
          <Tabs.Content value="gradients">
            <GradientEditor colors={colors} gradient={tools.gradient ?? defaultGradient(colors)} copy={copy}
              template={design.template} liveGradientRef={liveGradientRef}
              onChange={gradient => onChange({ gradient })} onReset={() => onChange({ gradient: DEFAULT_TOOLS.gradient })} />
          </Tabs.Content>
          <Tabs.Content value="accessibility">
            <AccessibilityTools design={design} preview={preview} onChange={onPreviewChange} onFix={onFix} />
          </Tabs.Content>
          {feedback}
        </div>
      </Tabs.Root>
    </section>
  )
}

function Shades({ colors, index, onChange, onAdd, copy }) {
  const base = colors[index]
  const scale = shadeScale(base)
  const full = colors.length >= MAX_PALETTE_SIZE

  function download(format, selected = false) {
    const name = selected ? `color-${index + 1}` : "palette"
    const json = format === "json"
    const filename = name + "-shades" + (format === "tailwind" ? "-tailwind" : "") + (json ? ".json" : ".css")
    downloadFile(filename, formatShades(colors, selected ? index : null, format), json ? "application/json" : "text/css")
  }

  return (
    <>
      <div className="tool-bar">
        <div className="shade-select">
          <label className="field-label" htmlFor="shade-source">Shade source</label>
          <div className="color-select">
            <i aria-hidden="true" style={{ background: base }} />
            <NativeSelect id="shade-source" value={index} onChange={event => onChange(Number(event.target.value))}>
              {colors.map((color, i) => <option key={i} value={i}>{i + 1} · {color}</option>)}
            </NativeSelect>
          </div>
        </div>
        <div className="tool-actions">
          <Button type="button" variant="outline" onClick={() => copy(formatShades(colors, index), "Shade scale CSS", "tools")}>
            <Copy /> Copy scale CSS
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline"><Download /> Export scales <ChevronDown /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => download("css", true)}>Download this scale as CSS</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => download("css")}>Download all scales as CSS</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => download("tailwind")}>Download Tailwind v4 theme</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => download("json")}>Download all scales as JSON</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="shade-scale" role="group" aria-label={`Shades of ${base}`}>
        {scale.map(({ step, hex }) => (
          <button type="button" key={step} aria-label={`Copy shade ${step}${step === 500 ? " Base" : ""} ${hex}`}
            className="shade" onClick={() => copy(hex, `Shade ${step} · ${hex}`, "tools")}>
            <span style={{ background: hex, color: buttonTextColor(hex) }}>
              {step}{" "}
              {step === 500 && <small>Base</small>}
            </span>{" "}
            <span className="hex">{hex}</span>
          </button>
        ))}
      </div>
      <div className="tool-bar shade-footer">
        <p className="subtle">Select a shade to copy its hex. The 500 shade keeps your exact color.</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="compact" variant="ghost" disabled={full}><Plus /> Add shade to palette <ChevronDown /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {scale.map(({ step, hex }) => (
              <DropdownMenuItem key={step} disabled={colors.includes(hex)} onSelect={() => onAdd(hex)}>
                <span className="shade-option">
                  <i aria-hidden="true" style={{ background: hex }} /> {step} <span className="hex">{hex}</span>
                  {colors.includes(hex) && <span>In palette</span>}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {full && <p className="subtle">Remove a swatch to add a shade. The palette holds {MAX_PALETTE_SIZE} colors.</p>}
    </>
  )
}

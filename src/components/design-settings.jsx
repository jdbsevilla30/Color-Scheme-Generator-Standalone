import { ChevronDown, Download, Link2 } from "lucide-react"
import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { COLOR_MODES, FONTS, SCALES, TEMPLATES, TYPE_LIMITS, VIEWPORTS } from "@/design/contract"
import { EXPORT_FORMATS } from "@/design/exports"
import { LivePreviewWindow } from "@/components/live-preview-window"
import { ShareDialog } from "@/live/share-dialog"

function Choice({ id, label, value, options, onChange }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <NativeSelect id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </NativeSelect>
  </div>
}

export function DesignToolbar({ design, outputDesign, owner, onSettings, onAssignment, siteMode, onSiteModeChange, onShare, onExport, onDownload, onSystem }) {
  const hasUploads = Boolean(design.media?.logoUpload || design.media?.imageUpload)
  const exportButton = useRef(null)
  const [popupBlocked, setPopupBlocked] = useState(false)
  return <div className="design-toolbar">
    <Choice id="design-template" label="Template" value={design.template} options={TEMPLATES} onChange={(template) => onSettings({ template })} />
    <Choice id="design-viewport" label="Viewport" value={design.viewport} options={
      Object.fromEntries(Object.entries(VIEWPORTS).map(([id, { width, height }]) => {
        const size = height ? `${width}×${height}` : `${width} px`
        return [id, `${id[0].toUpperCase() + id.slice(1)} · ${size}`]
      }))
    } onChange={(viewport) => onSettings({ viewport })} />
    <Choice id="color-assignment" label="Color assignment" value={design.palette.assignment ?? "manual"}
      options={{ auto: "Smart Auto", manual: "Manual" }} onChange={onAssignment} />
    {design.appearance?.showThemeSwitch === false && <Choice id="preview-theme" label="Preview theme"
      value={siteMode} options={COLOR_MODES} onChange={onSiteModeChange} />}
    <div className="palette-actions">
      <Button type="button" variant="outline" aria-describedby={hasUploads ? "preview-media-note" : undefined}
        onClick={onShare}><Link2 /> Copy preview link</Button>
      <LivePreviewWindow design={outputDesign} onBlocked={setPopupBlocked} />
      <ShareDialog design={outputDesign} owner={owner} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={exportButton} type="button" variant="outline"><Download /> Export design <ChevronDown /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onDownload}>Download website ZIP</DropdownMenuItem>
          {Object.entries(EXPORT_FORMATS).map(([path, label]) =>
            <DropdownMenuItem key={path} onSelect={() => onExport(path, label)}>Copy {label}</DropdownMenuItem>
          )}
          <hr className="my-1 border-border" />
          <DropdownMenuItem onSelect={() => onSystem("tokens", exportButton.current)}>Design system…</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onSystem("brand-kit", exportButton.current)}>Brand kit…</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onSystem("figma", exportButton.current)}>Export to Figma…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {popupBlocked && <p className="field-error" role="status">Allow pop-ups for this site, then choose Open live preview again.</p>}
    {hasUploads && <p className="subtle" id="preview-media-note">Preview links use preset artwork. Live sharing also excludes your uploads. Download the website ZIP to include your uploaded images.</p>}
  </div>
}

export function TypographySettings({ design, onSettings }) {
  function update(group, change) {
    onSettings({ typography: { ...design.typography, [group]: { ...design.typography[group], ...change } } })
  }
  return <div className="preview-settings typography-settings">
    {Object.entries(design.typography).map(([group, settings]) => (
      <fieldset key={group}>
        <legend>{group === "heading" ? "Heading typography" : "Body typography"}</legend>
        <div className="settings-grid">
          <Choice id={group + "-font"} label="Font" value={settings.font} options={
            Object.fromEntries(Object.entries(FONTS).map(([id, { label }]) => [id, label]))
          } onChange={(font) => update(group, {
            font,
            weight: FONTS[font].weights.includes(settings.weight) ? settings.weight : group === "heading" ? 700 : 400,
          })} />
          <Choice id={group + "-weight"} label="Weight" value={settings.weight} options={
            Object.fromEntries(FONTS[settings.font].weights.map((weight) => [weight, weight]))
          } onChange={(value) => update(group, { weight: Number(value) })} />
          <Choice id={group + "-scale"} label="Size scale" value={settings.scale} options={
            Object.fromEntries(Object.keys(SCALES).map((id) => [id, id[0].toUpperCase() + id.slice(1)]))
          } onChange={(scale) => update(group, { scale })} />
          {Object.entries(TYPE_LIMITS).map(([key, limits]) => (
            <div className="field" key={key}>
              <label htmlFor={group + "-" + key}>{key === "lineHeight" ? "Line height" : "Letter spacing (em)"}</label>
              <div className="type-range">
                <Input id={group + "-" + key} type="range" {...limits} value={settings[key]} aria-valuetext={settings[key] + (key === "letterSpacing" ? " em" : "")} onChange={(event) => update(group, { [key]: event.target.valueAsNumber })} />
                <span className="hex" aria-hidden="true">{settings[key].toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    ))}
  </div>
}

import { ChevronDown, Download, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { LivePreviewWindow } from "@/components/live-preview-window"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { FONTS, SCALES, TEMPLATES, TYPE_LIMITS, VIEWPORTS } from "@/design/contract"
import { EXPORT_FORMATS } from "@/design/exports"
import { ShareDialog } from "@/live/share-dialog"

function Choice({ id, label, value, options, onChange }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <NativeSelect id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </NativeSelect>
  </div>
}

export function DesignToolbar({ design, onSettings, owner, onShare, onExport, onDownload }) {
  return <div className="design-toolbar">
    <Choice id="design-template" label="Template" value={design.template} options={TEMPLATES} onChange={(template) => onSettings({ template })} />
    <Choice id="design-viewport" label="Viewport" value={design.viewport} options={
      Object.fromEntries(Object.entries(VIEWPORTS).map(([id, width]) => [id, `${id[0].toUpperCase() + id.slice(1)} · ${width} px`]))
    } onChange={(viewport) => onSettings({ viewport })} />
    <div className="palette-actions">
      <Button type="button" variant="outline" onClick={onShare}><Link2 /> Copy preview link</Button>
      <LivePreviewWindow design={design} />
      <ShareDialog design={design} owner={owner} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline"><Download /> Export design <ChevronDown /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onDownload}>Download website ZIP</DropdownMenuItem>
          {Object.entries(EXPORT_FORMATS).map(([path, label]) =>
            <DropdownMenuItem key={path} onSelect={() => onExport(path, label)}>Copy {label}</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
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

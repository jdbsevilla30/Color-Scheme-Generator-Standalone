import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HARMONIES } from "@/lib/palette"
import { harmonyStrip } from "@/lib/preview"

export function HarmonySelect({ value, onChange, seed }) {
  return (
    <div className="field harmony-field">
      <label htmlFor="scheme-mode">Harmony</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="scheme-mode"><SelectValue>{HARMONIES[value]}</SelectValue></SelectTrigger>
        <SelectContent>
          {Object.entries(HARMONIES).map(([mode, label]) => (
            <SelectItem key={mode} value={mode} textValue={label}>
              <span className="harmony-option">
                <span>{label}</span>
                <span className="harmony-strip" aria-hidden="true">
                  {harmonyStrip(seed, mode).map((color, index) => <i key={index} style={{ backgroundColor: color }} />)}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

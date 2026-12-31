import { useImperativeHandle, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, CircleAlert, RotateCcw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { COLOR_MODES } from "@/design/contract"
import { COLOR_FIELDS } from "@/design/element-colors"
import { assignColors } from "@/lib/assignment"
import { formatRatio } from "@/lib/contrast"
import { websiteReport } from "@/lib/website-contrast"

// Only suggest clearing an override when the change resolves an actual
// failure. It takes a separate, named action to remove an explicit color.
function resetOptions(design, report) {
  const actions = []
  function tryReset(label, patch) {
    const next = websiteReport({ ...design, ...patch })
    if (next.failures >= report.failures) return
    const fixed = report.rows.flatMap(row => {
      const after = next.rows.find(item => item.label === row.label)
      return report.modes.filter(mode => !row[mode].passed && (!after || after[mode].passed))
        .map(mode => row.label + " · " + mode)
    })
    actions.push({ label, patch, fixed })
  }
  for (const [mode, values] of Object.entries(design.themes ?? {})) {
    for (const role of Object.keys(values)) {
      const colors = { ...values }
      delete colors[role]
      const themes = { ...design.themes, [mode]: colors }
      if (!Object.keys(colors).length) delete themes[mode]
      tryReset(`Reset ${mode} ${role}`, { themes })
    }
  }
  const fields = { ...COLOR_FIELDS.content, ...COLOR_FIELDS.appearance }
  for (const key of Object.keys(design.elementColors ?? {})) {
    if (!fields[key]) continue
    const colors = { ...design.elementColors }
    delete colors[key]
    tryReset("Reset " + fields[key].toLowerCase() + " color", { elementColors: Object.keys(colors).length ? colors : undefined })
  }
  return actions
}

function Reading({ check }) {
  return <span className="contrast-verdict" data-passes={check.passed}>
    {check.passed ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
    <span className="sr-only">{check.passed ? "Pass" : "Fail"} </span>
    {formatRatio(check.ratio)}
  </span>
}

export function WebsiteContrast({ design, report, siteMode, onAssignment, onSettings, reviewContrast }) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef(null)
  const conflicts = useRef(null)
  const { rows, failures, modes } = report
  const manual = design.palette.assignment !== "auto"
  const overrides = useMemo(() => expanded && report.failures ? resetOptions(design, report) : [], [expanded, design, report])
  const summary = rows.filter(row => ["Page text", "Card text", "Button label"].includes(row.label))
  const failing = rows.filter(row => !row.light.passed || !row.dark.passed)
  const first = failing[0]
  const ordered = failures ? [...failing, ...rows.filter(row => row.light.passed && row.dark.passed)] : rows

  useImperativeHandle(reviewContrast, () => () => setExpanded(true), [])

  function fix() {
    const palette = assignColors(design.palette, { repair: true })
    const remaining = websiteReport({ ...design, palette }).failures
    if (remaining < failures) onAssignment(palette)
    if (remaining) {
      setExpanded(true)
      requestAnimationFrame(() => conflicts.current?.focus())
    } else {
      toggle.current.focus({ preventScroll: true })
    }
  }

  return <div className="website-contrast">
    <div className="check-bar">
      <button type="button" id="contrast-checks" className="check-toggle" ref={toggle} aria-expanded={expanded}
        aria-controls="website-checks" onClick={() => setExpanded(!expanded)}>
        Contrast checks <ChevronDown aria-hidden="true" />
      </button>
      <div className="check-summary" aria-live="polite" aria-atomic="true">
        {first ? <>
          <strong><CircleAlert aria-hidden="true" /> Low contrast · {failures} {failures === 1 ? "check" : "checks"}</strong>
          <span>{first.label}</span>
          {modes.filter(mode => !first[mode].passed).map(mode =>
            <span key={mode}>{COLOR_MODES[mode]} <b>{formatRatio(first[mode].ratio)}</b></span>)}
        </> : <>
          {expanded && <span className="sr-only">All solid color checks pass.</span>}
          <span className="check-mode">{COLOR_MODES[siteMode]}</span>
          {summary.map(row => <span key={row.label}>{row.label} <b>{formatRatio(row[siteMode].ratio)}</b></span>)}
        </>}
      </div>
      <div className="check-actions">
        {failures > 0 && <Button type="button" size="compact" onClick={fix}>Fix contrast</Button>}
        {manual && <Button type="button" size="compact" variant="outline" onClick={() => {
          onAssignment(assignColors(design.palette))
          toggle.current.focus({ preventScroll: true })
        }}><RotateCcw /> Reset to Auto</Button>}
      </div>
    </div>
    <div className="check-details" id="website-checks" hidden={!expanded}>
      {failures > 0 && <div className="check-notes check-repairs" ref={conflicts} tabIndex={-1}>
        <p>Fix contrast keeps custom colors. {overrides.length
          ? "Reset a color to inherit a value that resolves the listed checks."
          : "Review any remaining conflicts in Customize website or Color roles."}</p>
        {overrides.map(({ label, patch, fixed }) => <div className="check-actions" key={label}>
          <Button type="button" size="compact" variant="outline" onClick={() => {
            onSettings(patch)
            toggle.current.focus()
          }}>{label}</Button>
          <span>{fixed.join(", ")}</span>
        </div>)}
      </div>}
      <table>
        <caption className="sr-only">Website contrast by theme</caption>
        <thead><tr>
          <th scope="col">Solid colors</th><th scope="col">Target</th>
          <th scope="col">Light</th><th scope="col">Dark</th>
        </tr></thead>
        <tbody>{ordered.map(row => <tr key={row.label}>
          <th scope="row">{row.label}</th>
          <td>{row.limit}:1</td>
          <td><Reading check={row.light} /></td>
          <td><Reading check={row.dark} /></td>
        </tr>)}</tbody>
      </table>
      <div className="check-notes">
        <p>{manual
          ? "Manual keeps the same role assignments when you generate. Fix contrast adjusts shades once. Reset to Auto chooses roles again."
          : "Smart Auto looks for readable swatches and uses lighter or darker shades when needed. Your palette stays unchanged."}</p>
        <p>Checks use the lowest contrast across the relevant solid fills. Hover change is a design target. Keyboard focus also adds an outline.</p>
        {design.gradient && <p>Check the full gradient in the preview. These ratios use the solid colors beneath it.</p>}
      </div>
    </div>
  </div>
}

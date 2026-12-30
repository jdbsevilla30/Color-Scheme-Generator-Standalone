import { useMemo, useRef } from "react"
import { RadioGroup } from "radix-ui"
import { ArrowDown, ArrowLeftRight, ArrowRight, Check, Lock, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { COLOR_MODES } from "@/design/contract"
import {
  AA_LARGE, AA_NORMAL, AAA_LARGE, AAA_NORMAL, CONTRAST_ROLES, checkContrast, contrastFixes, formatRatio, previewMode,
} from "@/lib/contrast"
import { UI_CONTRAST, contrastRatio } from "@/lib/preview"
import { VISION_MODES, simulateVision } from "@/lib/vision"

const PAIRS = [["text", "background"], ["text", "surface"], ["accent", "background"]]

function ContrastFields({ palette, preview, onChange, result, compact = false }) {
  function field(side, label) {
    const id = (compact ? "contrast-" : "check-") + side
    const { locked, color } = result[side]
    return (
      <div className="field">
        <label htmlFor={id}>{label}{locked && <span className="lock-note"><Lock aria-hidden="true" /> Locked</span>}</label>
        <div className="color-select">
          <i aria-hidden="true" style={{ background: color }} />
          <NativeSelect id={id} value={preview[side]} onChange={event => {
            const value = event.target.value
            onChange({ ...preview, [side]: Object.hasOwn(CONTRAST_ROLES, value) ? value : Number(value) })
          }}>
            <optgroup label={COLOR_MODES[result.mode] + " roles"}>
              {Object.entries(CONTRAST_ROLES).map(([role, name]) => (
                <option key={role} value={role}>{name}{!compact && " · " + result.roles[role]}</option>
              ))}
            </optgroup>
            <optgroup label="Palette swatches">
              {palette.colors.map((hex, index) => (
                <option key={index} value={index}>{index + 1} · {hex}{palette.locks[index] && " (locked)"}</option>
              ))}
            </optgroup>
          </NativeSelect>
        </div>
      </div>
    )
  }
  return (
    <div className={compact ? "settings-grid" : "contrast-fields"}>
      {field("foreground", compact ? "Foreground" : "Foreground color")}
      {!compact && <Button type="button" variant="ghost" size="icon" aria-label="Swap contrast colors"
        onClick={() => onChange({ ...preview, foreground: preview.background, background: preview.foreground })}><ArrowLeftRight /></Button>}
      {field("background", compact ? "Against" : "Background color")}
    </div>
  )
}

function Verdict({ passed, children = null }) {
  return <span className="contrast-verdict" data-passes={passed}>
    {passed ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}{children ?? (passed ? "Pass" : "Fail")}
  </span>
}

function GradientContrastNote() {
  return <p className="subtle">Ratios use solid colors. Check text across the gradient in the website preview.</p>
}

export function PreviewContrast({ design, preview, onChange, onReview }) {
  const result = checkContrast(design, preview)
  const { roles, foreground, background, ratio, buttonRatio } = result
  return (
    <fieldset className="contrast-settings">
      <legend>Text contrast ({COLOR_MODES[result.mode].toLowerCase()})</legend>
      {design.gradient && <GradientContrastNote />}
      <ContrastFields palette={design.palette} preview={preview} onChange={onChange} result={result} compact />
      <div className="contrast-output" aria-live="polite">
        <div className="contrast-summary">
          <strong>{formatRatio(ratio)}</strong>
          <span className="hex subtle">{foreground.color} on {background.color}</span>
        </div>
        <div className="contrast-results">
          <Verdict passed={ratio >= AA_NORMAL}>Normal text {ratio >= AA_NORMAL ? "passes" : "fails"} AA</Verdict>
          <Verdict passed={ratio >= AA_LARGE}>Large text {ratio >= AA_LARGE ? "passes" : "fails"} AA</Verdict>
        </div>
      </div>
      <p className="subtle button-contrast">Button text <span className="hex">{roles.buttonText}</span> on <span className="hex">{roles[result.buttonBackground]}</span> · {formatRatio(buttonRatio)}</p>
      <Button type="button" variant="outline" size="compact" className="role-action" onClick={onReview}>
        {ratio < AA_NORMAL ? "Review AA fixes" : "Open accessibility tools"} <ArrowRight />
      </Button>
    </fieldset>
  )
}

function ContrastResults({ result, resultRef }) {
  const { ratio, foreground, background } = result
  return (
    <div ref={resultRef} className="contrast-details" tabIndex={-1} aria-live="polite">
      <div className="contrast-sample" style={{ color: foreground.color, background: background.color }}>
        <span aria-hidden="true">Aa</span>
        <span>Sample text</span>
      </div>
      <div className="contrast-metrics">
        <div className="contrast-summary">
          <strong>{formatRatio(ratio)}</strong>
          <span className="hex subtle">{foreground.color} on {background.color}</span>
        </div>
        <table>
          <caption className="sr-only">WCAG 2.2 text contrast</caption>
          <thead><tr><th scope="col">Text size</th><th scope="col">AA</th><th scope="col">AAA</th></tr></thead>
          <tbody>
            {[[ "Normal", AA_NORMAL, AAA_NORMAL ], [ "Large", AA_LARGE, AAA_LARGE ]].map(([size, aa, aaa]) => (
              <tr key={size}>
                <th scope="row">{size}</th>
                {[aa, aaa].map(limit => (
                  <td key={limit}><Verdict passed={ratio >= limit} /> <span className="threshold">≥ {limit}:1</span></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function FixSuggestions({ fixes, result, onFix }) {
  const { foreground, background, mode } = result
  if (result.ratio >= AA_NORMAL) return null
  const same = foreground.value === background.value ||
    (foreground.target === "palette" && background.target === "palette" && foreground.index === background.index)
  return (
    <div className="contrast-fixes">
      <h4>AA fixes for normal text</h4>
      {same ? (
        <p className="subtle">Both sides use the same color source. Choose a different swatch or reassign a color role.</p>
      ) : (
        <>
          {[foreground, background].filter(side => side.locked).map(side => (
            <p key={side.value} className="subtle">{side.label} uses locked color {side.index + 1}. Unlock it in the palette to allow changes.</p>
          ))}
          {fixes.length === 0 && !foreground.locked && !background.locked &&
            <p className="subtle">No single-color fix is available. Choose a different swatch for one side.</p>}
          {fixes.map(fix => {
            const { selection, hex, ratio } = fix
            const target = selection.target === "element" ? "Custom color"
              : selection.target === "theme" ? COLOR_MODES[mode] : "Color " + (selection.index + 1)
            return (
              <div className="fix-option" key={selection.value}>
                <div>
                  <strong>{selection.label}{selection.label !== target && " · " + target}</strong>
                  <span className="fix-values">
                    <i aria-hidden="true" style={{ background: hex }} /><span className="hex">{hex}</span>
                    <ArrowRight aria-hidden="true" />{formatRatio(ratio)}
                  </span>
                </div>
                <Button type="button" size="compact" variant="outline" aria-label={`Apply AA fix to ${selection.label}, ${hex}`} onClick={() => onFix(fix)}>
                  Apply AA fix
                </Button>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

function VisionControl({ colors, preview, onChange }) {
  return (
    <div className="vision-control">
      <h3>Color vision</h3>
      <p className="subtle">Simulate the palette and website preview. Contrast checks and exports use the original colors.</p>
      <RadioGroup.Root className="vision-options" aria-label="Color vision simulation" value={preview.vision}
        onValueChange={vision => onChange({ ...preview, vision })}>
        {Object.entries(VISION_MODES).map(([vision, label]) => (
          <RadioGroup.Item key={vision} value={vision}>
            <span className="vision-check" aria-hidden="true"><RadioGroup.Indicator><Check /></RadioGroup.Indicator></span>
            {label}
            <span className="vision-strip" aria-hidden="true">
              {colors.map((hex, i) => <i key={i} style={{ background: simulateVision(hex, vision) }} />)}
            </span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <Button type="button" variant="ghost" size="compact" onClick={() => {
        const title = document.getElementById("preview-title")
        title.focus({ preventScroll: true })
        title.scrollIntoView({ block: "start" })
      }}>View website preview <ArrowDown /></Button>
    </div>
  )
}

export function AccessibilityTools({ design, preview, onChange, onFix }) {
  const result = checkContrast(design, preview)
  const resultRef = useRef(null)
  const fixes = useMemo(() => contrastFixes(design, preview), [design, preview])
  const { roles } = result

  return (
    <>
      <div className="accessibility-layout">
        <div className="contrast-editor">
          <div className="tool-bar">
            <h3>WCAG contrast</h3>
            <NativeSelect value={result.mode} aria-label="Website color mode" onChange={event => {
              const mode = event.target.value
              onChange({ ...preview, siteMode: mode === previewMode(design, preview) ? undefined : mode })
            }}>
              {Object.entries(COLOR_MODES).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </NativeSelect>
          </div>
          <ContrastFields palette={design.palette} preview={preview} onChange={onChange} result={result} />
          <ContrastResults result={result} resultRef={resultRef} />
          {design.gradient && <GradientContrastNote />}
          <p className="subtle">Large text starts at 18 pt regular or 14 pt bold. Results use the full, unrounded ratio.</p>
          <FixSuggestions result={result} fixes={fixes} onFix={fix => {
            onFix(fix)
            resultRef.current.focus()
          }} />
        </div>
        <VisionControl colors={design.palette.colors} preview={preview} onChange={onChange} />
      </div>
      <div className="website-pairs">
        <h3>Website pairs</h3>
        <div>
          {[...PAIRS, ["buttonText", result.buttonBackground]].map(([foreground, background]) => {
            const ratio = contrastRatio(roles[foreground], roles[background])
            const passes = ratio >= (foreground === "accent" ? UI_CONTRAST : AA_NORMAL)
            const selected = preview.foreground === foreground && preview.background === background
            return (
              <button type="button" key={foreground + background} aria-pressed={selected}
                onClick={() => onChange({ ...preview, foreground, background })}>
                <span>{CONTRAST_ROLES[foreground]} on {CONTRAST_ROLES[background].toLowerCase()}</span>
                <span><b>{formatRatio(ratio)}</b><Verdict passed={passes}>{passes ? "AA pass" : "AA fail"}</Verdict></span>
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

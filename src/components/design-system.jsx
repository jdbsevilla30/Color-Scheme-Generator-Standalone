import { useEffect, useMemo, useRef, useState } from "react"
import { RadioGroup, Tabs } from "radix-ui"
import { Check, Copy, Download, Moon, Sun, ZoomIn, ZoomOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { useCopyFallback } from "@/components/use-copy-fallback"
import { Button as SampleButton, Card, Notice, TextField } from "@/design/components"
import { COLOR_MODES, VIEWPORTS, normalizeDesign } from "@/design/contract"
import { downloadFile, downloadUrl } from "@/design/browser"
import { brandPdf, brandSheet } from "@/design/brand-kit"
import { TYPE_LABELS, designSystem } from "@/design/system"
import { archiveSystem, CODE_FILES, systemFiles, systemProperties } from "@/design/system-exports"
import { AA_NORMAL, buttonTextColor, contrastRatio } from "@/lib/preview"
import { formatRatio } from "@/lib/contrast"
import "../design-system.css"

const TABS = { tokens: "Tokens", components: "Components", "brand-kit": "Brand kit", figma: "Figma" }
const ROLES = {
  primary: "Primary", secondary: "Secondary", background: "Background", surface: "Surface",
  text: "Text", muted: "Muted", border: "Border", focus: "Focus",
  success: "Success", warning: "Warning", error: "Error", info: "Info",
}

function ThemeChoice({ mode, onChange }) {
  return <RadioGroup.Root className="system-theme" value={mode} onValueChange={onChange} aria-label="Design system theme">
    <RadioGroup.Item value="light"><Sun /> Light</RadioGroup.Item>
    <RadioGroup.Item value="dark"><Moon /> Dark</RadioGroup.Item>
  </RadioGroup.Root>
}

function Tokens({ system, copy }) {
  const { themes, mode, typography, spacing, radius, shadows } = system
  const colors = themes[mode]
  return <div className="system-tokens">
    <div>
      <h3>Color roles</h3>
      <div className="system-colors">
        {Object.entries(ROLES).map(([role, label]) => {
          const hex = colors[role]
          return <button key={role} type="button" aria-label={`Copy ${label} ${hex}`}
            onClick={() => copy(hex, label + " " + hex)}>
            <span style={{ background: hex, color: colors["on-" + role] ?? buttonTextColor(hex) }}>
              {label}<Copy aria-hidden="true" />
            </span>
            <code>{hex}</code>
          </button>
        })}
      </div>
      <p className="subtle">Select a color to copy its HEX value. Primary follows the website accent.</p>
    </div>
    <div>
      <h3>Typography</h3>
      <dl className="system-type" style={systemProperties(system, mode)}>
        {Object.entries(typography).map(([name, settings]) => (
          <div key={name}>
            <dt style={{ fontFamily: `var(--ds-${name}-font)`,
              fontSize: `min(var(--type-limit, 64px), ${settings.fontSize}px)`, fontWeight: settings.weight, letterSpacing: settings.letterSpacing + "em" }}>
              {TYPE_LABELS[name]}
            </dt>
            <dd>{settings.family} · {settings.weight} · {settings.fontSize} px{settings.mobileSize !== settings.fontSize && ` / ${settings.mobileSize} px mobile`}</dd>
          </div>
        ))}
      </dl>
      <h3>Spacing & effects</h3>
      <dl className="system-details">
        <div><dt>Spacing</dt><dd>{Object.values(spacing).join(" · ")} px</dd></div>
        <div><dt>Radius</dt><dd>Cards {radius.card} px · Buttons {radius.button === 999 ? "pill" : radius.button + " px"}</dd></div>
        <div><dt>Shadows</dt><dd>{shadows.card !== "none" ? "Cards and buttons" : shadows.button !== "none" ? "Buttons" : "Off"}</dd></div>
      </dl>
    </div>
  </div>
}

function Components({ system }) {
  const [name, setName] = useState("")
  const [message, setMessage] = useState(null)
  const { themes, mode } = system
  const colors = themes[mode]
  function save(event) {
    event.preventDefault()
    setMessage(name.trim() ? "Your sample is ready." : "Enter a name first.")
  }
  return <>
    <div className="system-examples ds-page" style={systemProperties(system, mode)}>
      <Card>
        <h3 className="ds-subheading">Project details</h3>
        <form onSubmit={save}>
          <TextField label="Project name" placeholder={system.name} maxLength={60} value={name}
            onChange={event => { setName(event.target.value); setMessage(null) }} />
          <div className="system-actions">
            <SampleButton type="submit">Save</SampleButton>
            <SampleButton variant="secondary" onClick={() => { setName(""); setMessage(null) }}>Reset</SampleButton>
          </div>
          {message && <Notice tone={name.trim() ? "success" : "error"} role="status">{message}</Notice>}
        </form>
      </Card>
      <div className="system-notices">
        <Notice tone="success">Success · Changes saved</Notice>
        <Notice tone="warning">Warning · Unsaved edits</Notice>
        <Notice tone="error">Error · Check your entry</Notice>
        <Notice>Info · Preview only</Notice>
      </div>
    </div>
    <p className="subtle">Try the field and buttons. This example uses your website’s button and card settings. It doesn’t save any data.</p>
    <h3>Text contrast on solid fills</h3>
    <div className="system-pairs">
      {[["Button", "button-text", "button"], ["Secondary", "on-secondary", "secondary"], ["Card", "text", "surface"]].map(([label, text, fill]) => {
        const ratio = contrastRatio(colors[text], colors[fill])
        return <span key={label}>{label} · {formatRatio(ratio)} · {ratio >= AA_NORMAL ? "AA" : "Review"}</span>
      })}
    </div>
  </>
}

function BrandKit({ design, system, run }) {
  const [sheet, setSheet] = useState(null)
  const [error, setError] = useState(null)
  const [enlarged, setEnlarged] = useState(false)
  const viewport = useRef(null)
  useEffect(() => {
    let current = true
    setSheet(null)
    setError(null)
    brandSheet(design, system).then(result => {
      if (current) setSheet(result)
    }).catch(error => { if (current) setError(error.message) })
    return () => { current = false }
  }, [design, system])
  useEffect(() => {
    if (enlarged) viewport.current.focus()
    else viewport.current.scrollTo(0, 0)
  }, [enlarged])
  function download(format) {
    run(() => {
      if (format === "PDF") downloadFile("brand-kit.pdf", brandPdf(sheet.canvas), "application/pdf")
      else downloadUrl("brand-kit.png", sheet.png)
      return `Brand kit ${format} download started.`
    })
  }
  return <div className="system-brand">
    <div>
      <h3>Brand sheet</h3>
      <p className="subtle">Your website name, logo, {system.palette.length} {system.palette.length === 1 ? "swatch" : "swatches"}, type pairing and examples in light and dark.</p>
      <p className="subtle">Change the name or logo in <strong>Customize website</strong>. The sheet uses solid fills to show the underlying colors.</p>
      <div className="system-actions">
        <Button disabled={!sheet} onClick={() => download("PNG")}><Download /> Download PNG</Button>
        <Button disabled={!sheet} variant="outline" onClick={() => download("PDF")}><Download /> Download PDF</Button>
      </div>
      {error ? <p role="alert" className="field-error">{error}</p> :
        <p className="subtle" role="status">{sheet ? `${sheet.canvas.width} × ${sheet.canvas.height} px · One page` : "Preparing sheet…"}</p>}
      {sheet && <Button variant="outline" size="compact" className="mt-4" onClick={() => setEnlarged(value => !value)}>
        {enlarged ? <><ZoomOut /> Fit sheet</> : <><ZoomIn /> Enlarge preview</>}
      </Button>}
      {enlarged && <p className="subtle">Scroll or use the arrow keys to see the whole sheet.</p>}
    </div>
    <div ref={viewport} className="brand-preview" role="region" aria-label="Brand sheet preview"
      data-enlarged={enlarged} tabIndex={enlarged ? 0 : undefined}>
      {sheet && <div className="brand-sheet">
        <img src={sheet.png} width={sheet.canvas.width} height={sheet.canvas.height}
          alt={`${system.name} brand sheet with ${system.typography.hero.family} headings and ${system.typography.body.family} body text. Palette ${system.palette.join(", ")}.`} />
      </div>}
    </div>
  </div>
}

function Figma({ design, system, copy, run }) {
  const json = JSON.stringify(normalizeDesign(design), null, 2) + "\n"
  return <div className="system-figma">
    <h3>Import into Figma Design</h3>
    <p className="subtle">Create an editable {VIEWPORTS[design.viewport].width} px layout with Auto Layout, local color variables, text styles and reusable components.</p>
    <ol>
      <li>
        <strong>Install the local plugin once</strong>
        <p className="subtle">Unzip the download. In Figma desktop, choose Plugins → Development → Import plugin from manifest. Select <code>manifest.json</code>.</p>
        <Button asChild variant="outline"><a href="./figma-plugin.zip" download><Download /> Download Figma plugin</a></Button>
      </li>
      <li>
        <strong>Export the design</strong>
        <p className="subtle">{system.name} · {COLOR_MODES[system.mode]}. {design.media?.logoUpload || design.media?.imageUpload ? "The JSON includes your uploaded images." : "Both color themes are included."}</p>
        <div className="system-actions">
          <Button onClick={() => run(() => {
            downloadFile("design.json", json, "application/json")
            return "Design JSON download started."
          })}><Download /> Download Design JSON</Button>
          <Button variant="outline" onClick={() => copy(json, "Design JSON")}><Copy /> Copy Design JSON</Button>
        </div>
      </li>
      <li>
        <strong>Create editable layers</strong>
        <p className="subtle">Open an editable Figma file and run <strong>Color Scheme Generator</strong> from Development. Load or paste the JSON, then select <strong>Create editable design</strong>. Browser effects and controls are approximated.</p>
      </li>
    </ol>
  </div>
}

export default function DesignSystem({ design, initialTab }) {
  const [tab, setTab] = useState(initialTab)
  const [selectedMode, setSelectedMode] = useState(null)
  const [path, setPath] = useState("design-system.css")
  const [feedback, setFeedback] = useState(null)
  const request = useRef(0)
  const model = useMemo(() => designSystem(design), [design])
  const system = selectedMode && ["tokens", "components"].includes(tab) ? { ...model, mode: selectedMode } : model
  const preview = useRef(null)
  const manual = useCopyFallback(feedback?.value && feedback)
  useEffect(() => {
    if (!feedback || feedback.error) return
    const timer = setTimeout(() => setFeedback(null), 3000)
    return () => clearTimeout(timer)
  }, [feedback])

  function clear() {
    request.current++
    setFeedback(null)
  }
  async function run(action, value) {
    const id = ++request.current
    try {
      const text = await action()
      if (id === request.current) setFeedback({ text })
    } catch (error) {
      if (id === request.current) setFeedback({
        error: true, value, text: value ? "Clipboard unavailable. Copy the selected value below." : error.message || "Export failed. Try again.",
      })
    }
  }
  function copy(value, label) {
    run(async () => {
      await navigator.clipboard.writeText(value)
      return label + " copied."
    }, value)
  }
  function download() {
    run(() => {
      downloadFile("design-system.zip", archiveSystem(systemFiles(system)), "application/zip")
      return "Design system ZIP download started."
    })
  }
  const isCode = tab === "tokens" || tab === "components"

  return <Tabs.Root className="system-body" value={tab} onValueChange={next => {
    clear()
    setTab(next)
    if (preview.current) preview.current.scrollTop = 0
  }}>
    <Tabs.List className="system-tabs" aria-label="Design system">
      {Object.entries(TABS).map(([key, label]) => <Tabs.Trigger key={key} value={key}>{label}</Tabs.Trigger>)}
    </Tabs.List>
    <div ref={preview} className="system-scroll">
      {isCode && <div className="system-bar">
        <ThemeChoice mode={system.mode} onChange={value => { clear(); setSelectedMode(value) }} />
        <span className="subtle">Code includes both themes and starts in {system.mode} mode.</span>
      </div>}
      <Tabs.Content value="tokens"><Tokens system={system} copy={copy} /></Tabs.Content>
      <Tabs.Content value="components"><Components system={system} /></Tabs.Content>
      <Tabs.Content value="brand-kit"><BrandKit design={design} system={model} run={run} /></Tabs.Content>
      <Tabs.Content value="figma"><Figma design={design} system={model} copy={copy} run={run} /></Tabs.Content>
    </div>
    <div className="system-feedback" role="status" data-error={feedback?.error}>
      {feedback && <p>{!feedback.error && <Check aria-hidden="true" />}{feedback.text}</p>}
      {feedback?.value && <textarea ref={manual} aria-label="Value to copy" className="hex" rows={2} readOnly
        value={feedback.value} onFocus={event => event.target.select()} />}
    </div>
    {isCode && <div className="system-footer">
      <div className="system-actions">
        <NativeSelect aria-label="Code format" value={path} onChange={event => { clear(); setPath(event.target.value) }}>
          {Object.entries(CODE_FILES).map(([file, label]) => <option key={file} value={file}>{label}</option>)}
        </NativeSelect>
        <Button variant="outline" onClick={() => copy(systemFiles(system)[path], CODE_FILES[path])}><Copy /> Copy code</Button>
      </div>
      <Button onClick={download}><Download /> Download system ZIP</Button>
      <p className="subtle">The ZIP includes CSS, Tailwind v4, React components, JSON tokens and an offline example. Keep the CSS beside the React and Tailwind files.</p>
    </div>}
  </Tabs.Root>
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ArrowUpRight, Hourglass, RotateCw, Undo2 } from "lucide-react"
import { ColorTools } from "@/components/color-tools"
import { CustomColor } from "@/components/custom-color"
import { HarmonySelect } from "@/components/harmony-select"
import { ImageImport } from "@/components/image-import"
import { InterfacePreview } from "@/components/interface-preview"
import { PaletteActions } from "@/components/palette-actions"
import { RecentPalettes } from "@/components/recent-palettes"
import { SavedSessions } from "@/components/saved-sessions"
import { ProjectMenu } from "@/projects/workspace"
import { ProjectBar } from "@/projects/bar"
import { same, STARTER_PALETTE } from "@/projects/model"
import { Swatch } from "@/components/swatch"
import { ThemeToggle } from "@/components/theme-toggle"
import { useCopyFallback } from "@/components/use-copy-fallback"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DEFAULT_HARMONY, DEFAULT_SEED, HARMONIES, MAX_PALETTE_SIZE, PALETTE_SIZE, fetchPalette, normalizeHex, resizePalette } from "@/lib/palette"
import { DEFAULT_ROLES, ROLE_LABELS } from "@/lib/preview"
import { refreshAssignment, setManualRole } from "@/lib/assignment"
import { websiteReport } from "@/lib/website-contrast"
import { defaultGradient, placedGradient, setPlacement } from "@/lib/gradients"
import { addToHistory, loadHistory, saveHistory, shareUrl } from "@/lib/snapshots"
import { DEFAULT_PREVIEW, DEFAULT_TOOLS, loadSessions, newSessionId, saveSession, sessionData } from "@/lib/sessions"

import { useLiveOwner } from "@/live/use-owner"
import { ChatDock } from "@/live/chat"
import { DESIGN_DEFAULTS } from "@/design/contract"
import { designShareUrl, readSharedDesign } from "@/design/sharing"
import { copyArtifact, downloadWebsite } from "@/design/browser"

const REQUEST_TIMEOUT = 10000
const PALETTE_SCROLL_THRESHOLD = 8
const HEX_ERROR = "Enter 3 or 6 hex digits, such as #7AC or #7652CD."

function sharedWorkspace(design) {
  const gradient = design?.gradient
  const tools = gradient
    ? { ...DEFAULT_TOOLS, tab: placedGradient(gradient) ? "gradients" : DEFAULT_TOOLS.tab, gradient }
    : DEFAULT_TOOLS
  return { design, tools, preview: { ...DEFAULT_PREVIEW, siteMode: design?.initialMode } }
}

function initialWorkspace() {
  const shared = readSharedDesign(window.location.href)
  const defaults = { generator: undefined, saved: undefined, fromLink: false, tools: DEFAULT_TOOLS, preview: DEFAULT_PREVIEW }
  if (shared.palette) return { ...defaults, ...shared, ...sharedWorkspace(shared.design), fromLink: true }
  const last = loadSessions()[0]
  if (last) return {
    ...defaults, ...last,
    palette: last.design.palette,
    saved: { id: last.id, savedAt: last.savedAt },
    invalid: shared.invalid && "This share link is invalid. Your last session was restored.",
  }
  return { ...defaults, ...shared, palette: shared.invalid ? shared.palette : STARTER_PALETTE }
}

function designSettings({ template, viewport, typography, themes, content, media, appearance, elementColors }) {
  return { template, viewport, typography, themes, content, media, appearance, elementColors }
}

export function App({ workspace }) {
  const project = workspace.current
  const [initial] = useState(() => project ? {
    ...project.draft, palette: project.draft.design.palette,
  } : initialWorkspace())
  const visitId = useRef(null)
  const [workspaceKey, setWorkspaceKey] = useState(0)
  const [saved, setSaved] = useState(initial.saved)
  const [settings, setSettings] = useState(() => designSettings(initial.design ?? DESIGN_DEFAULTS))
  const [preview, setPreview] = useState(initial.preview ?? DEFAULT_PREVIEW)
  const [tools, setTools] = useState(initial.tools ?? DEFAULT_TOOLS)
  const [seedText, setSeedText] = useState(initial.generator?.seed ?? initial.palette?.seed ?? DEFAULT_SEED)
  const [picker, setPicker] = useState(seedText)
  const [seedError, setSeedError] = useState(false)
  const [harmony, setHarmony] = useState(initial.generator?.harmony ?? initial.palette?.harmony ?? DEFAULT_HARMONY)
  const [countText, setCountText] = useState(String(initial.generator?.count ?? initial.palette?.colors.length ?? PALETTE_SIZE))
  const [countError, setCountError] = useState(null)
  const [palette, setPalette] = useState(initial.palette)
  const paletteRef = useRef(initial.palette)
  const [history, setHistory] = useState(() => project ? [] : loadHistory())
  const [invalidLink, setInvalidLink] = useState(initial.invalid)
  const [pending, setPending] = useState(false)
  const [deleted, setDeleted] = useState(null)
  const [status, setStatus] = useState(null)
  const [manualCopy, setManualCopy] = useState(null)
  const copyField = useCopyFallback(status?.manualCopy && status)
  const design = useMemo(() => ({ ...settings, version: 1, palette }), [settings, palette])
  // Only the active fill affects rendering and contrast. A paused placement
  // can still be resumed from a shared design or its JSON.
  const gradient = placedGradient(tools.gradient)
  const website = useMemo(() => gradient ? { ...design, gradient } : design, [design, gradient])
  const initialMode = preview.siteMode ?? (preview.colorMode === "palette" ? undefined : preview.colorMode)
  const outputDesign = useMemo(() => ({
    ...design,
    ...(initialMode && { initialMode }),
    ...(tools.gradient?.target && { gradient: tools.gradient }),
  }), [design, initialMode, tools.gradient])
  const owner = useLiveOwner(outputDesign, state => {
    openSession(sharedWorkspace(state))
    setStatus(null)
  }, project?.draftKey)
  const report = useMemo(() => website.palette && websiteReport(website), [website])
  const liveGradientRef = useRef(null)
  const reviewContrast = useRef(null)
  const paletteSize = palette?.colors.length ?? PALETTE_SIZE
  const locked = palette?.locks.filter(Boolean).length ?? 0
  const unlocked = paletteSize - locked
  const scrollablePalette = paletteSize > PALETTE_SCROLL_THRESHOLD
  const count = Number(countText)
  const session = useMemo(() => design.palette && sessionData(design, { seed: picker, harmony, count }, preview, tools),
    [design, picker, harmony, count, preview, tools])
  const openedSession = useRef(initial.fromLink || initial.saved ? session : null)
  const noChanges = unlocked === 0 && count === locked
  const request = useRef(null)
  const copyRequest = useRef(0)
  const seedField = useRef(null)
  const generateButton = useRef(null)
  const paletteList = useRef(null)
  const focusAfterDelete = useRef(null)
  const initialSection = useRef(window.location.hash)

  function resizeToolSelections(before, after, removed) {
    // Deleting an earlier swatch shifts its neighbors. When regenerating a
    // smaller palette, preserve any surviving locked colors at their new slots.
    function remap(value, fallback) {
      if (typeof value !== "number") return value
      if (removed !== undefined) return value === removed ? fallback : value > removed ? value - 1 : value
      const position = after.indexOf(before[value])
      return position >= 0 ? position : value < after.length ? value : fallback
    }
    setPreview(current => ({
      ...current,
      foreground: remap(current.foreground, DEFAULT_PREVIEW.foreground),
      background: remap(current.background, DEFAULT_PREVIEW.background),
    }))
    setSettings(current => {
      if (!current.elementColors) return current
      const elementColors = Object.fromEntries(Object.entries(current.elementColors).map(([key, source]) =>
        [key, remap(source, before[source])]))
      return { ...current, elementColors }
    })
    setTools(current => ({
      ...current,
      shadeIndex: remap(current.shadeIndex, null),
      gradient: current.gradient && {
        ...current.gradient,
        // A removed source becomes a custom color, preserving the gradient.
        stops: current.gradient.stops.map(stop => ({ ...stop, source: remap(stop.source, before[stop.source]) })),
      },
    }))
  }

  function updatePalette(next, record = false, previous = null, removed) {
    copyRequest.current++
    setDeleted(null)
    setManualCopy(null)
    setStatus(null)
    const before = paletteRef.current?.colors
    if (before && next.colors.length < before.length) resizeToolSelections(before, next.colors, removed)
    paletteRef.current = next
    setPalette(next)
    if (record) setHistory((entries) => addToHistory(entries, next, previous))
  }

  // Only a change to the actual swatches triggers automatic assignment.
  // Viewing a saved palette, following a link or toggling a lock never does.
  function updateColors(next, removed) {
    updatePalette(refreshAssignment(next), true, null, removed)
  }

  function assignmentSettings(current) {
    if (!current) return { assignment: "auto" }
    return current.assignment ? { assignment: current.assignment, shades: current.shades } : {}
  }

  async function generate(seed, mode, count = PALETTE_SIZE) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    copyRequest.current++
    setPending(true)
    setManualCopy(null)
    setStatus(null)
    let timer
    try {
      let colors = []
      if (count > (paletteRef.current?.locks.filter(Boolean).length ?? 0)) {
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error("Generation timed out. Try again."))
            controller.abort()
          }, REQUEST_TIMEOUT)
        })
        colors = await Promise.race([fetchPalette(seed, mode, controller.signal, count), deadline])
      }
      if (request.current !== controller) return
      const current = paletteRef.current
      updateColors({
        seed,
        harmony: mode,
        ...resizePalette(current, count, colors),
        ...assignmentSettings(current),
      })
      setStatus({ text: "Palette generated.", kind: "success", area: "generator" })
    } catch (error) {
      if (request.current !== controller) return
      setStatus({ text: error.message, kind: "error", area: "generator" })
    } finally {
      clearTimeout(timer)
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  useEffect(() => {
    if (initial.palette) {
      setHistory((entries) => addToHistory(entries, initial.palette))
    } else {
      generate(DEFAULT_SEED, DEFAULT_HARMONY)
    }
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [])

  useEffect(() => { if (!project) saveHistory(history) }, [project, history])

  useEffect(() => {
    if (status?.manualCopy || status?.area !== "tools") return
    const timer = setTimeout(() => setStatus(current => current === status ? null : current), 3000)
    return () => clearTimeout(timer)
  }, [status])

  useLayoutEffect(() => {
    if (!palette) return
    const section = initialSection.current
    initialSection.current = null
    if (section === "#color-tools" || section === "#website-customizer") {
      document.getElementById(section === "#color-tools" ? "color-tools" : "preview-title")?.scrollIntoView({ block: "start" })
    }
  }, [palette])

  const persistSession = useCallback((data, finish = false) => {
    visitId.current ??= newSessionId()
    const result = saveSession(visitId.current, data)
    if (result && finish) visitId.current = null
    setSaved(result && { ...result, finished: finish })
    if (result && (initial.fromLink || initial.invalid)) {
      // Let a refresh resume the saved edit after opening a share link.
      const url = new URL(window.location.href)
      if (url.searchParams.has("design") || url.searchParams.has("palette")) {
        url.searchParams.delete("design")
        url.searchParams.delete("palette")
        window.history.replaceState(window.history.state, "", url)
      }
    }
  }, [initial])

  useEffect(() => {
    // Reopening an unchanged design or just viewing a link leaves the last visit intact.
    if (!project && session && session !== openedSession.current) persistSession(session)
  }, [session, persistSession, project])

  // A remote edit keeps the mounted editor and the user's tool selection.
  // Apply a replacement once, without sending the previous render back.
  const applied = useRef(project?.replacement)
  useLayoutEffect(() => {
    if (!project || !session) return
    if (applied.current === project.replacement) {
      project.edit(session)
      return
    }
    applied.current = project.replacement
    setDeleted(null)
    const next = project.draft
    const cloud = project.access.cloud
    const paletteChanged = !same(paletteRef.current, next.design.palette)
    if (paletteChanged || !cloud && !same(session.generator, next.generator)) {
      restorePalette(next.design.palette, next.generator)
      setStatus(null)
    }
    setSettings(designSettings(next.design))
    setPreview(current => cloud
      ? { ...current, colorMode: "palette", siteMode: next.preview.siteMode }
      : next.preview)
    setTools(current => cloud
      ? { ...current, gradient: next.tools.gradient, shadeIndex: paletteChanged ? null : current.shadeIndex }
      : next.tools)
  }, [project, project?.replacement, session])

  useLayoutEffect(() => {
    const index = focusAfterDelete.current
    if (index === null) return
    focusAfterDelete.current = null
    const swatch = paletteList.current?.children[index]
    swatch?.querySelector("[data-swatch-edit]")?.focus()
  }, [paletteSize])

  function changeSeed(value) {
    setSeedText(value)
    const valid = normalizeHex(value)
    if (valid) {
      setPicker(valid)
      setSeedError(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (noChanges) return
    if (count < locked) {
      setCountError(`Choose at least ${locked} colors to keep the locked swatches.`)
      event.currentTarget.elements.count.focus()
      return
    }
    const seed = normalizeHex(seedText)
    if (!seed) {
      setSeedError(true)
      seedField.current.focus()
      return
    }
    changeSeed(seed)
    setInvalidLink(false)
    if (event.nativeEvent.submitter?.name === "retry") generateButton.current.focus()
    generate(seed, harmony, count)
  }

  function editColor(index, hex) {
    const current = paletteRef.current
    if (current.colors[index] === hex) return
    if (current.colors.includes(hex)) return `${hex} is already in the palette.`
    cancelGeneration()
    updateColors({
      ...current,
      colors: current.colors.map((color, position) => position === index ? hex : color),
    })
    setStatus({ text: `Color ${index + 1} updated to ${hex}.`, kind: "success" })
  }

  function toggleLock(index) {
    const current = paletteRef.current
    const locks = current.locks.map((locked, position) => position === index ? !locked : locked)
    setCountError(null)
    updatePalette({
      ...current,
      locks,
    }, true, current)
    const color = current.colors[index]
    setStatus({ text: locks[index]
      ? `${color} stays during generation and image import. You can still edit or delete it.`
      : `${color} unlocked.` })
  }

  function addColor(hex, role, area = "palette") {
    const current = paletteRef.current
    const index = current.colors.length
    if (current.colors.includes(hex)) return `${hex} is already in the palette.`
    if (index >= MAX_PALETTE_SIZE) return `A palette can have up to ${MAX_PALETTE_SIZE} colors.`
    cancelGeneration()
    const next = {
      ...current,
      colors: [...current.colors, hex],
      locks: [...current.locks, true],
    }
    updateColors(role ? setManualRole(next, role, index) : next)
    setCountText((value) => Number(value) === index ? String(index + 1) : value)
    setCountError(null)
    setStatus({
      text: role ? `${hex} added and assigned to ${ROLE_LABELS[role]}.` : `${hex} added to the palette.`,
      kind: "success",
      area: role ? "preview" : area,
    })
  }

  function deleteColor(index) {
    const current = paletteRef.current
    const color = current.colors[index]
    const size = current.colors.length - 1
    if (!color || size === 0) return

    const roles = Object.fromEntries(Object.entries(current.roles).map(([role, position]) => {
      if (position === index) return [role, Math.min(DEFAULT_ROLES[role], size - 1)]
      return [role, position > index ? position - 1 : position]
    }))
    cancelGeneration()
    focusAfterDelete.current = Math.min(index, size - 1)
    updateColors({
      ...current,
      colors: current.colors.filter((_, position) => position !== index),
      locks: current.locks.filter((_, position) => position !== index),
      roles,
    }, index)
    setCountText((value) => Number(value) === size + 1 ? String(size) : value)
    setCountError(null)
    setStatus({ text: `${color} deleted from the palette.`, kind: "success" })
    setDeleted({
      index, palette: current, countText, elementColors: settings.elementColors,
      foreground: preview.foreground, background: preview.background,
      shadeIndex: tools.shadeIndex, gradient: tools.gradient,
    })
  }

  function undoDelete() {
    cancelGeneration()
    focusAfterDelete.current = deleted.index
    updatePalette(deleted.palette, true)
    setSettings(current => ({ ...current, elementColors: deleted.elementColors }))
    setPreview(current => ({ ...current, foreground: deleted.foreground, background: deleted.background }))
    setTools(current => ({ ...current, shadeIndex: deleted.shadeIndex, gradient: deleted.gradient }))
    setCountText(deleted.countText)
    setCountError(null)
    setStatus({ text: `${deleted.palette.colors[deleted.index]} restored.`, kind: "success" })
  }

  function changeRole(role, index) {
    const current = paletteRef.current
    updatePalette(setManualRole(current, role, index), true, current)
  }

  function cancelGeneration() {
    request.current?.abort()
    request.current = null
    setPending(false)
  }

  function restorePalette(snapshot, generator) {
    cancelGeneration()
    setInvalidLink(false)
    setSeedError(false)
    setManualCopy(null)
    changeSeed(generator?.seed ?? snapshot.seed)
    setHarmony(generator?.harmony ?? snapshot.harmony)
    setCountText(String(generator?.count ?? snapshot.colors.length))
    setCountError(null)
    updatePalette(snapshot, true)
    setStatus({ text: "Recent palette restored.", kind: "success" })
  }

  function openSession(entry) {
    const nextDesign = entry?.design ?? { ...DESIGN_DEFAULTS, palette: STARTER_PALETTE }
    visitId.current = null
    setWorkspaceKey(key => key + 1)
    restorePalette(nextDesign.palette, entry?.generator)
    setSettings(designSettings(nextDesign))
    setPreview(entry?.preview ?? DEFAULT_PREVIEW)
    setTools(entry?.tools ?? DEFAULT_TOOLS)
    setStatus({ text: entry ? "Session restored." : "New session started.", kind: "success" })
  }

  function importSeed(color) {
    changeSeed(color)
    setStatus({ text: `Base color set to ${color}.`, kind: "success" })
  }

  function applyImageColors(colors) {
    const current = paletteRef.current
    const next = resizePalette(current, current?.colors.length ?? PALETTE_SIZE, colors)
    cancelGeneration()
    setInvalidLink(false)
    setManualCopy(null)
    setSeedError(false)
    changeSeed(picker)
    updateColors({
      seed: picker,
      harmony,
      ...next,
      source: "image",
      ...assignmentSettings(current),
    })
    setStatus({ text: "Image colors applied.", kind: "success" })
  }

  async function copy(value, label, area = "palette") {
    const current = ++copyRequest.current
    try {
      await navigator.clipboard.writeText(value)
      if (current !== copyRequest.current) return
      setManualCopy(null)
      setStatus({ text: `${label} copied.`, kind: "success", area })
    } catch {
      if (current !== copyRequest.current) return
      setManualCopy(value)
      setStatus({ text: "Clipboard unavailable. Copy the selected value below.", kind: "error", manualCopy: true, area })
    }
  }

  function changeSettings(change) {
    // Undo must never roll a newer color link or placement back.
    if (typeof change === "function" || Object.hasOwn(change, "elementColors")) setDeleted(null)
    copyRequest.current++
    setManualCopy(null)
    setStatus((message) => message?.manualCopy || ["preview", "tools"].includes(message?.area) ? null : message)
    setSettings(current => ({ ...current, ...(typeof change === "function" ? change(current) : change) }))
  }

  function clearToolFeedback(websiteChanged) {
    copyRequest.current++
    if (status?.area === "tools" || (websiteChanged && status?.area === "preview")) {
      setManualCopy(null)
      setStatus(null)
    }
  }

  function changeTools(change) {
    if ("gradient" in change || "shadeIndex" in change) setDeleted(null)
    clearToolFeedback(Object.hasOwn(change, "gradient"))
    setTools(current => ({ ...current, ...change }))
  }

  function changePlacement(enabled, target) {
    const current = tools.gradient ?? defaultGradient(palette.colors)
    changeTools({ gradient: setPlacement(current, enabled, target) })
  }

  function changePreview(next) {
    if (next.foreground !== preview.foreground || next.background !== preview.background) setDeleted(null)
    clearToolFeedback(next.siteMode !== preview.siteMode || next.colorMode !== preview.colorMode)
    setPreview(next)
  }

  function openTool(tab) {
    changeTools({ tab })
    requestAnimationFrame(() => {
      const target = document.querySelector(`[data-tool="${tab}"]`)
      if (target instanceof HTMLElement) target.focus({ preventScroll: true })
      document.getElementById("color-tools")?.scrollIntoView({ block: "start" })
    })
  }

  function jumpToSection(event) {
    // The project route uses the URL fragment to resume this tab on reload.
    const target = document.getElementById(event.currentTarget.hash.slice(1))
    if (!target) return
    event.preventDefault()
    if (target.id === "contrast-checks") reviewContrast.current?.()
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: "start" })
  }

  function applyContrastFix({ design: next, selection, hex }) {
    if (paletteRef.current !== palette || palette.locks[selection.index]) return
    cancelGeneration()
    if (selection.target === "theme") changeSettings({ themes: next.themes })
    else if (selection.target === "element") changeSettings({ elementColors: next.elementColors })
    else updatePalette(next.palette, true)
    setStatus({ text: `${selection.label} updated to ${hex}. Normal text passes AA.`, area: "tools", kind: "success" })
  }

  async function designAction(action) {
    const current = ++copyRequest.current
    setManualCopy(null)
    try {
      await action(current)
    } catch (error) {
      if (current !== copyRequest.current) return
      setStatus({ text: error.message || "Design export failed. Try again.", kind: "error", area: "preview" })
    }
  }

  function renderFeedback(area) {
    const active = (status?.area ?? "palette") === area
    const message = active ? status : null
    return <>
      <p className="status" id={area + "-status"} data-kind={message?.kind} role="status">{message?.text}</p>
      {message?.manualCopy && manualCopy !== null && (
        <div className="field manual-copy">
          <label htmlFor={area + "-manual-copy"}>Value to copy</label>
          <textarea ref={copyField} id={area + "-manual-copy"} aria-describedby={area + "-status"} className="hex" readOnly value={manualCopy} rows={Math.min(8, manualCopy.split("\n").length + 1)} onFocus={(event) => event.target.select()} />
        </div>
      )}
    </>
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>Color Scheme Generator</div>
          <div className="header-actions">
            <ProjectMenu workspace={workspace} session={session} live={owner.session?.active} />
            {!project && <>
              <SavedSessions live={owner.session?.active} session={session} saved={saved} onSave={() => persistSession(session, true)} onOpen={openSession} />
              <RecentPalettes history={history} onRestore={restorePalette} />
            </>}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="shell main">
        {saved === null && <p className="status" data-kind="error" role="alert">Session not saved. Browser storage is blocked or full. Export your design before leaving.</p>}
        {project ? <ProjectBar workspace={workspace} /> : <div className="intro">
          <h1>Find your palette.</h1>
          <p>Start with a base color or an image.</p>
        </div>}

        <form id="generator" className="toolbar" onSubmit={submit}>
          <div className="field seed-field">
            <label htmlFor="seed-hex">Base color</label>
            <div className="seed-control">
              <Input type="color" value={picker.toLowerCase()} aria-label="Pick a base color" onChange={(event) => changeSeed(event.target.value.toUpperCase())} />
              <Input id="seed-hex" ref={seedField} value={seedText} spellCheck={false} autoComplete="off" aria-invalid={seedError} aria-describedby={seedError ? "seed-error" : undefined} onChange={(event) => changeSeed(event.target.value)} onBlur={() => {
                const valid = normalizeHex(seedText)
                if (valid) changeSeed(valid)
              }} />
            </div>
            {seedError && <p className="field-error" id="seed-error" role="alert">{HEX_ERROR}</p>}
          </div>

          <HarmonySelect value={harmony} onChange={setHarmony} seed={picker} />

          <div className="field count-field">
            <div className="count-label">
              <label className="field-label" htmlFor="palette-count">Palette size</label>
              <span className="subtle" id="palette-count-hint">1–{MAX_PALETTE_SIZE}<span className="sr-only"> colors</span></span>
            </div>
            <Input id="palette-count" name="count" type="number" min={1} max={MAX_PALETTE_SIZE} step={1} required value={countText}
              aria-invalid={Boolean(countError)} aria-describedby={countError ? "palette-count-error palette-count-hint" : "palette-count-hint"} onChange={(event) => {
                setDeleted(null)
                setCountText(event.target.value)
                setCountError(null)
              }} />
            {countError && <p className="field-error" id="palette-count-error" role="alert">{countError}</p>}
          </div>

          <Button ref={generateButton} className="generate" type="submit" disabled={noChanges} aria-busy={pending}
            aria-describedby={noChanges ? "locked-message" : undefined}>
            {pending ? <Hourglass /> : <RotateCw />} Generate palette
          </Button>
          <ImageImport palette={palette} onSeed={importSeed} onApply={applyImageColors} />
          {noChanges && <p className="subtle self-center" id="locked-message" role="status">Unlock a color or increase the palette size to generate new colors.</p>}
        </form>
        <div className="generator-feedback">
          <p className="status" role="status" data-kind={status?.area === "generator" ? status.kind : undefined}>
            {pending ? "Generating palette…" : status?.area === "generator" && status.text}
          </p>
          {status?.area === "generator" && status.kind === "error" && !noChanges &&
            <Button type="submit" name="retry" form="generator" size="compact" variant="outline">Retry</Button>}
          {palette && !pending && status?.area !== "generator" && <span className="subtle copy-cue">Tap a color to copy its hex value</span>}
        </div>
        {invalidLink && <p className="status" data-kind="error" role="status">{invalidLink}</p>}

        <section className="results" aria-labelledby="palette-title">
          <div className="section-header">
            <div>
              <h2 id="palette-title">Your palette</h2>
              {palette && <p className="subtle">{palette.source === "image" ? "Image palette" : HARMONIES[palette.harmony]} · {paletteSize} {paletteSize === 1 ? "color" : "colors"}</p>}
            </div>
            {palette && <PaletteActions colors={palette.colors} copy={copy} onShare={() => copy(shareUrl(palette, window.location.href), "Palette link")}>
              <CustomColor colorCount={palette.colors.length} onAdd={addColor} />
            </PaletteActions>}
          </div>
          {palette && <div className="palette-shortcuts">
            <a href="#tools-title" onClick={jumpToSection}>Skip to color tools</a>
            <a href="#preview-title" onClick={jumpToSection}>Skip to website preview</a>
          </div>}
          {scrollablePalette && <p className="subtle strip-hint" id="strip-hint">Scroll horizontally for more colors.</p>}
          <div aria-busy={pending}>
            {palette ? (
              <ul key={workspaceKey} ref={paletteList} className="palette" aria-label="Palette colors"
                onClickCapture={event => {
                  // After removal the second click can land on a different control.
                  if (deleted && event.detail > 1) event.stopPropagation()
                }}
                aria-describedby={scrollablePalette ? "strip-hint" : undefined}
                data-scrollable={scrollablePalette || undefined} tabIndex={scrollablePalette ? 0 : undefined}>
                {palette.colors.map((color, index) => (
                  <Swatch key={`${paletteSize}-${index}`} color={color} index={index} locked={palette.locks[index]}
                    canDelete={paletteSize > 1} onDelete={deleteColor} onEdit={editColor} onLock={toggleLock} onCopy={copy} />
                ))}
              </ul>
            ) : <div className="empty-palette" />}
          </div>
          {deleted && <Button type="button" size="compact" variant="outline" className="undo-delete" onClick={undoDelete}>
            <Undo2 /> Undo deletion of {deleted.palette.colors[deleted.index]}
          </Button>}
          {renderFeedback("palette")}
          {report?.failures > 0 && <p className="subtle contrast-notice" role="status">
            Some website colors have low contrast. <a href="#contrast-checks" onClick={jumpToSection}>Review fixes</a>
          </p>}
        </section>
        {palette && <ColorTools key={"tools-" + workspaceKey} design={website} tools={tools} onChange={changeTools}
          liveGradientRef={liveGradientRef}
          preview={preview} onPreviewChange={changePreview} onFix={applyContrastFix}
          onAdd={hex => addColor(hex, null, "tools")} copy={copy} feedback={renderFeedback("tools")} />}
        {palette && <InterfacePreview
          key={workspaceKey}
          design={website}
          outputDesign={outputDesign}
          owner={owner}
          onPlacement={changePlacement}
          liveGradientRef={liveGradientRef}
          previewControls={preview}
          onPreviewChange={changePreview}
          onOpenTool={openTool}
          report={report}
          reviewContrast={reviewContrast}
          onAssignment={next => updatePalette(next, true)}
          onRoleChange={changeRole}
          onAddRoleColor={addColor}
          onSettings={changeSettings}
          onShare={() => designAction(() => copy(designShareUrl(outputDesign, window.location.href),
            website.media?.imageUpload || website.media?.logoUpload ? "Preview link without uploaded images" : "Preview link", "preview"))}
          onExport={(path, label) => designAction(() => copy(copyArtifact(outputDesign, path), label, "preview"))}
          onDownload={() => designAction(async (current) => {
            await downloadWebsite(outputDesign)
            if (current !== copyRequest.current) return
            setStatus({ text: "Website ZIP download started.", kind: "success", area: "preview" })
          })}
          feedback={<div className="preview-feedback">{renderFeedback("preview")}</div>}
        />}
      </main>
      <footer className="shell site-footer">
        <a href="https://www.thecolorapi.com/">Powered by The Color API <ArrowUpRight aria-hidden="true" /></a>
      </footer>
      {owner.session?.active && <ChatDock chat={owner.chat} template={outputDesign.template} />}
    </>
  )
}

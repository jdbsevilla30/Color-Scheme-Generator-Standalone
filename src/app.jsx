import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ArrowUpRight, RotateCw } from "lucide-react"
import { CustomColor } from "@/components/custom-color"
import { HarmonySelect } from "@/components/harmony-select"
import { ImageImport } from "@/components/image-import"
import { InterfacePreview } from "@/components/interface-preview"
import { PaletteActions } from "@/components/palette-actions"
import { RecentPalettes } from "@/components/recent-palettes"
import { Swatch } from "@/components/swatch"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DEFAULT_HARMONY, DEFAULT_SEED, HARMONIES, MAX_PALETTE_SIZE, PALETTE_SIZE, fetchPalette, fillUnlocked, normalizeHex, resizePalette } from "@/lib/palette"
import { DEFAULT_ROLES, ROLE_LABELS } from "@/lib/preview"
import { addToHistory, loadHistory, saveHistory, shareUrl } from "@/lib/snapshots"

import { DESIGN_DEFAULTS } from "@/design/contract"
import { designShareUrl, readSharedDesign } from "@/design/sharing"
import { copyArtifact, downloadWebsite } from "@/design/browser"
import { useLiveOwner } from "@/live/use-owner"

const REQUEST_TIMEOUT = 10000
const PALETTE_SCROLL_THRESHOLD = 8
const HEX_ERROR = "Enter 3 or 6 hex digits, such as #7AC or #7652CD."
/** @type {Omit<NonNullable<ReturnType<typeof readSharedDesign>["palette"]>, "source"> & {source?: string}} */
const STARTER_PALETTE = {
  seed: "#24674E",
  harmony: "analogic",
  colors: ["#17362C", "#24674E", "#BFC99F", "#EAEFE1", "#FAF8F0"],
  locks: [false, false, false, false, false],
  roles: { background: 4, text: 0, surface: 3, accent: 1 },
}

export function App() {
  const [shared] = useState(() => {
    const restored = readSharedDesign(window.location.href)
    if (restored.palette || restored.invalid) return restored
    return { ...restored, palette: STARTER_PALETTE }
  })
  const [settings, setSettings] = useState(() => {
    const { template, viewport, typography, themes } = shared.design ?? DESIGN_DEFAULTS
    return { template, viewport, typography, themes }
  })
  const [seedText, setSeedText] = useState(shared.palette?.seed ?? DEFAULT_SEED)
  const [picker, setPicker] = useState(seedText)
  const [seedError, setSeedError] = useState(false)
  const [harmony, setHarmony] = useState(shared.palette?.harmony ?? DEFAULT_HARMONY)
  const [countText, setCountText] = useState(String(shared.palette?.colors.length ?? PALETTE_SIZE))
  const [countError, setCountError] = useState(null)
  const [palette, setPalette] = useState(shared.palette)
  const paletteRef = useRef(shared.palette)
  const [history, setHistory] = useState(loadHistory)
  const [invalidLink, setInvalidLink] = useState(shared.invalid)
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState(null)
  const [manualCopy, setManualCopy] = useState(null)
  const design = useMemo(() => ({ ...settings, version: 1, palette }), [settings, palette])
  const paletteSize = palette?.colors.length ?? PALETTE_SIZE
  const locked = palette?.locks.filter(Boolean).length ?? 0
  const unlocked = paletteSize - locked
  const scrollablePalette = paletteSize > PALETTE_SCROLL_THRESHOLD
  const count = Number(countText)
  const noChanges = unlocked === 0 && count === locked
  const request = useRef(null)
  const copyRequest = useRef(0)
  const seedField = useRef(null)
  const paletteList = useRef(null)
  const focusAfterDelete = useRef(null)
  const owner = useLiveOwner(design, (state) => {
    request.current?.abort()
    request.current = null
    setPending(false)
    updatePalette(state.palette)
    setSeedText(state.palette.seed)
    setPicker(state.palette.seed)
    setHarmony(state.palette.harmony)
    setCountText(String(state.palette.colors.length))
    setCountError(null)
    setSeedError(false)
    setInvalidLink(false)
    const { template, viewport, typography, themes } = state
    setSettings({ template, viewport, typography, themes })
    setStatus(null)
  })

  function updatePalette(next, record = false, previous = null) {
    copyRequest.current++
    setManualCopy(null)
    setStatus((message) => message?.manualCopy || message?.area === "preview" ? null : message)
    paletteRef.current = next
    setPalette(next)
    if (record) setHistory((entries) => addToHistory(entries, next, previous))
  }

  async function generate(seed, mode, count = PALETTE_SIZE) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setManualCopy(null)
    setStatus({ text: "Generating palette…" })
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
      if ((current?.locks.filter(Boolean).length ?? 0) > count) {
        throw new Error("Unlock colors or increase the palette size to keep all locked colors.")
      }
      updatePalette({
        seed,
        harmony: mode,
        ...resizePalette(current, count, colors),
      }, true)
      setStatus({ text: "Palette generated.", kind: "success" })
    } catch (error) {
      if (request.current !== controller) return
      setStatus({ text: error.message, kind: "error" })
    } finally {
      clearTimeout(timer)
      if (request.current === controller) {
        request.current = null
        setPending(false)
      }
    }
  }

  useEffect(() => {
    if (shared.palette) {
      setHistory((entries) => addToHistory(entries, shared.palette))
    } else {
      generate(DEFAULT_SEED, DEFAULT_HARMONY)
    }
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [])

  useEffect(() => saveHistory(history), [history])

  useLayoutEffect(() => {
    const index = focusAfterDelete.current
    if (index === null) return
    focusAfterDelete.current = null
    const swatch = paletteList.current?.children[index]
    const button = swatch?.querySelector("[data-swatch-delete]:enabled") ?? swatch?.querySelector("[data-swatch-edit]")
    button?.focus()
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
    generate(seed, harmony, count)
  }

  function editColor(index, hex) {
    const current = paletteRef.current
    if (current.colors[index] === hex) return
    if (current.colors.includes(hex)) return `${hex} is already in the palette.`
    updatePalette({
      ...current,
      colors: current.colors.map((color, position) => position === index ? hex : color),
    }, true)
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
  }

  function addColor(hex, role) {
    const current = paletteRef.current
    const index = current.colors.length
    if (current.colors.includes(hex)) return `${hex} is already in the palette.`
    if (index >= MAX_PALETTE_SIZE) return `A palette can have up to ${MAX_PALETTE_SIZE} colors.`
    cancelGeneration()
    updatePalette({
      ...current,
      colors: [...current.colors, hex],
      locks: [...current.locks, true],
      roles: role ? { ...current.roles, [role]: index } : current.roles,
    }, true)
    setCountText((value) => Number(value) === index ? String(index + 1) : value)
    setCountError(null)
    setStatus({
      text: role ? `${hex} added and assigned to ${ROLE_LABELS[role]}.` : `${hex} added to the palette.`,
      kind: "success",
      area: role ? "preview" : "palette",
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
    updatePalette({
      ...current,
      colors: current.colors.filter((_, position) => position !== index),
      locks: current.locks.filter((_, position) => position !== index),
      roles,
    }, true)
    setCountText((value) => Number(value) === size + 1 ? String(size) : value)
    setCountError(null)
    setStatus({ text: `${color} deleted from the palette.`, kind: "success" })
  }

  function changeRole(role, index) {
    const current = paletteRef.current
    updatePalette({ ...current, roles: { ...current.roles, [role]: index } }, true, current)
  }

  function cancelGeneration() {
    request.current?.abort()
    request.current = null
    setPending(false)
  }

  function restorePalette(snapshot) {
    cancelGeneration()
    setInvalidLink(false)
    setSeedError(false)
    setManualCopy(null)
    changeSeed(snapshot.seed)
    setHarmony(snapshot.harmony)
    setCountText(String(snapshot.colors.length))
    setCountError(null)
    updatePalette(snapshot, true)
    setStatus({ text: "Recent palette restored.", kind: "success" })
  }

  function importSeed(color) {
    changeSeed(color)
    setStatus({ text: `Base color set to ${color}.`, kind: "success" })
  }

  function applyImageColors(colors) {
    const current = paletteRef.current
    const slots = current?.locks.filter((lock) => !lock).length ?? PALETTE_SIZE
    if (!slots || colors.length < slots) return
    cancelGeneration()
    setInvalidLink(false)
    setManualCopy(null)
    setSeedError(false)
    changeSeed(picker)
    updatePalette({
      seed: picker,
      harmony,
      colors: current ? fillUnlocked(current, colors) : colors.slice(0, PALETTE_SIZE),
      locks: current?.locks ?? Array(PALETTE_SIZE).fill(false),
      roles: current?.roles ?? DEFAULT_ROLES,
      source: "image",
    }, true)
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
      setStatus({ text: "Clipboard unavailable. Select and copy the value below.", kind: "error", manualCopy: true, area })
    }
  }

  function changeSettings(change) {
    copyRequest.current++
    setManualCopy(null)
    setStatus((message) => message?.manualCopy || message?.area === "preview" ? null : message)
    setSettings((current) => ({ ...current, ...change }))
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
      <p className="status" data-kind={message?.kind} role="status">{message?.text}</p>
      {message?.manualCopy && manualCopy !== null && (
        <div className="field manual-copy">
          <label htmlFor={area + "-manual-copy"}>Value to copy</label>
          <textarea id={area + "-manual-copy"} className="hex" readOnly value={manualCopy} rows={Math.min(8, manualCopy.split("\n").length + 1)} onFocus={(event) => event.target.select()} />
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
            <RecentPalettes history={history} onRestore={restorePalette} />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="shell main">
        <div className="intro">
          <h1>Find your palette.</h1>
          <p>Start with a base color, choose a harmony, and add the colors your project needs.</p>
        </div>

        <form className="toolbar" onSubmit={submit}>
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
            <label htmlFor="palette-count">Palette size</label>
            <Input id="palette-count" name="count" type="number" min={1} max={MAX_PALETTE_SIZE} step={1} required value={countText}
              aria-invalid={Boolean(countError)} aria-describedby={countError ? "palette-count-error palette-count-hint" : "palette-count-hint"} onChange={(event) => {
                setCountText(event.target.value)
                setCountError(null)
              }} />
            <p className="subtle" id="palette-count-hint">1–{MAX_PALETTE_SIZE} colors</p>
            {countError && <p className="field-error" id="palette-count-error" role="alert">{countError}</p>}
          </div>

          <Button className="generate" type="submit" disabled={noChanges} aria-describedby={noChanges ? "locked-message" : undefined}><RotateCw /> Generate palette</Button>
          <ImageImport unlocked={unlocked} onSeed={importSeed} onApply={applyImageColors} />
          {noChanges && <p className="subtle self-center" id="locked-message" role="status">Unlock a color or increase the palette size to generate new colors.</p>}
        </form>
        {invalidLink && <p className="status" data-kind="error" role="status">{invalidLink}</p>}

        <section className="results" aria-labelledby="palette-title">
          <div className="section-header">
            <div>
              <h2 id="palette-title">Your palette</h2>
              {palette && <p className="subtle">{palette.source === "image" ? "Image palette" : HARMONIES[palette.harmony]} · {palette.colors.length} colors</p>}
            </div>
            {palette && <PaletteActions colors={palette.colors} copy={copy} onShare={() => copy(shareUrl(palette, window.location.href), "Share link")}>
              <CustomColor colorCount={palette.colors.length} onAdd={addColor} />
            </PaletteActions>}
          </div>
          <div aria-busy={pending}>
            {palette ? (
              <ul ref={paletteList} className="palette" aria-label="Palette colors"
                data-scrollable={scrollablePalette || undefined} tabIndex={scrollablePalette ? 0 : undefined}>
                {palette.colors.map((color, index) => (
                  <Swatch key={`${paletteSize}-${index}`} color={color} index={index} locked={palette.locks[index]}
                    canDelete={paletteSize > 1} onDelete={deleteColor} onEdit={editColor} onLock={toggleLock} onCopy={copy} />
                ))}
              </ul>
            ) : <div className="empty-palette" />}
          </div>
          {renderFeedback("palette")}
        </section>
        {palette && <InterfacePreview
          design={design}
          onRoleChange={changeRole}
          onAddRoleColor={addColor}
          onSettings={changeSettings}
          owner={owner}
          onShare={() => designAction(() => copy(designShareUrl(design, window.location.href), "Preview link", "preview"))}
          onExport={(path, label) => designAction(() => copy(copyArtifact(design, path), label, "preview"))}
          onDownload={() => designAction(async (current) => {
            await downloadWebsite(design)
            if (current !== copyRequest.current) return
            setStatus({ text: "Website ZIP download started.", kind: "success", area: "preview" })
          })}
          feedback={<div className="preview-feedback">{renderFeedback("preview")}</div>}
        />}
      </main>
      <footer className="shell site-footer">
        <a href="https://www.thecolorapi.com/">Powered by The Color API <ArrowUpRight aria-hidden="true" /></a>
      </footer>
    </>
  )
}

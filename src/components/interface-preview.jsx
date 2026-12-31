import { lazy, Suspense, useMemo, useRef, useState } from "react"
import { Expand, Eye, Layers, SlidersHorizontal } from "lucide-react"
import { PreviewContrast } from "@/components/accessibility-tools"
import { WebsiteContrast } from "@/components/website-contrast"
import { CustomColor } from "@/components/custom-color"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { ROLE_LABELS } from "@/lib/preview"
import { assignColors, baseRoleColors } from "@/lib/assignment"
import { GRADIENT_TARGETS } from "@/lib/gradients"
import { previewMode } from "@/lib/contrast"
import { VISION_MODES } from "@/lib/vision"

import { DesignToolbar, TypographySettings } from "@/components/design-settings"
import { FullscreenPreview, PreviewFrame } from "@/components/preview-frame"
import { WebsiteCustomizer } from "@/components/website-customizer"
import { LiveStatus } from "@/live/status"
import { COLOR_MODES, TEMPLATES, VIEWPORTS, designMode, resolveTokens } from "@/design/contract"
import { resolvePageSettings } from "@/design/customization"
import { elementColorCss } from "@/design/element-colors"
import { TEMPLATE_MODELS } from "@/design/templates"
import { previewDocument } from "@/design/browser"
import { gradientTint, previewArtwork } from "@/design/render"

const DesignSystem = lazy(() => import("./design-system").catch(() => ({
  default: () => <p role="alert" className="p-5">The design system couldn’t load. Check your connection and reload the editor to try again.</p>,
})))

export function InterfacePreview({ design, outputDesign, owner, report, reviewContrast, onPlacement, liveGradientRef, previewControls, onPreviewChange, onOpenTool, onAssignment, onRoleChange, onAddRoleColor, onSettings, onShare, onExport, onDownload, feedback }) {
  const { colorMode, vision } = previewControls
  const [fullscreen, setFullscreen] = useState(false)
  const [systemTab, setSystemTab] = useState(() => window.location.hash === "#design-system" ? "tokens" : null)
  const systemOpener = useRef(null)
  const [customizing, setCustomizing] = useState(() => window.location.hash === "#website-customizer")
  const [previewHover, setPreviewHover] = useState(false)
  const customizeButton = useRef(null)
  const { colors, roles, shades = {} } = design.palette
  const baseColors = baseRoleColors(design.palette)
  const mode = previewMode(design, previewControls)
  // Keep the frame and its sample interactions alive while typing or adjusting styles.
  const { version, template, palette, typography, themes, media, gradient } = design
  const { logo, image, logoUpload, imageUpload } = media ?? {}
  const source = useMemo(() => previewDocument({
    version, template, palette, typography, themes, media: { logo: "none", image: "none" },
  }, mode, vision), [version, template, palette, typography, themes, mode, vision])
  const artwork = useMemo(() => previewArtwork(template, { logo, image, logoUpload, imageUpload }),
    [template, logo, image, logoUpload, imageUpload])
  const settings = useMemo(() => resolvePageSettings(TEMPLATE_MODELS[template], design), [design])
  const colorCss = useMemo(() => elementColorCss(design, vision, previewHover), [design, vision, previewHover])
  const fullscreenReturn = useRef(null)
  const { width, height } = VIEWPORTS[design.viewport]
  const title = TEMPLATES[design.template] + " preview"
  const tokens = resolveTokens(design.palette, mode, design.themes?.[mode])
  const siteMode = previewControls.siteMode ?? mode
  const tint = useMemo(() => gradient && gradientTint(design,
    resolveTokens(design.palette, siteMode, design.themes?.[siteMode])), [design, gradient, siteMode])
  const frameProps = {
    source, settings, artwork, colorCss, title, width, gradient, colors, vision, tint, siteMode,
    onSiteModeChange: next => onPreviewChange({ ...previewControls, siteMode: next === mode ? undefined : next }),
  }

  function changeThemeColor(role, value) {
    onSettings({ themes: { ...design.themes, [mode]: { ...design.themes?.[mode], [role]: value.toUpperCase() } } })
  }

  function resetThemeColors() {
    const themes = { ...design.themes }
    delete themes[mode]
    onSettings({ themes })
  }

  function openFullscreen(target, scrollY = window.scrollY) {
    fullscreenReturn.current = { target, scrollY }
    setFullscreen(true)
  }

  function closeFullscreen() {
    setFullscreen(false)
    const { target, scrollY } = fullscreenReturn.current
    fullscreenReturn.current = null
    const focus = target?.isConnected && !target.disabled ? target : customizeButton.current
    focus?.focus({ preventScroll: true })
    window.scrollTo({ top: scrollY, behavior: "instant" })
    if (focus?.closest(".website-customizer [role=tabpanel]")) {
      focus.scrollIntoView({ block: "nearest", behavior: "instant" })
    }
  }

  return (
    <section className="preview-section" aria-labelledby="preview-title">
      <div className="section-header">
        <div>
          <div className="preview-heading">
            <h2 id="preview-title" tabIndex={-1}>Website preview</h2>
            {owner.session?.active && <LiveStatus status={owner.status} />}
          </div>
          {gradient && <p className="subtle" role="status">
            {gradient.target === "buttons" && design.template === "dashboard"
              ? "This dashboard has no buttons. Your button gradient is saved for other templates."
              : `${GRADIENT_TARGETS[gradient.target].label} · Gradient included in preview links and website exports.${tint !== "transparent" ? " Tinted for readability." : ""}`}
          </p>}
        </div>
        <div className="palette-actions">
          <Button ref={customizeButton} type="button" variant={customizing ? "outline" : "default"}
            aria-expanded={customizing} aria-controls="website-customizer" onClick={() => setCustomizing(!customizing)}>
            <SlidersHorizontal /> Customize website
          </Button>
          <Dialog open={!!systemTab} onOpenChange={open => setSystemTab(open ? "tokens" : null)}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline"><Layers /> Design system</Button>
            </DialogTrigger>
            <DialogContent closeLabel="Close design system" className="system-dialog" onCloseAutoFocus={event => {
              if (!systemOpener.current) return
              event.preventDefault()
              systemOpener.current.focus({ preventScroll: true })
              systemOpener.current = null
            }}>
              <div className="system-heading">
                <DialogTitle>Design system</DialogTitle>
                <DialogDescription>{settings.fields.siteName} · {TEMPLATES[template]}</DialogDescription>
              </div>
              <Suspense fallback={<p role="status" className="p-5">Loading design system…</p>}>
                <DesignSystem design={outputDesign} initialTab={systemTab} />
              </Suspense>
            </DialogContent>
          </Dialog>
          <Button type="button" variant="outline" aria-haspopup="dialog" onClick={event => openFullscreen(event.currentTarget)}><Expand /> Fullscreen</Button>
        </div>
      </div>

      <DesignToolbar {...{ design, outputDesign, owner, onSettings, onShare, onExport, onDownload, siteMode }} onSystem={(tab, trigger) => {
        systemOpener.current = trigger
        setSystemTab(tab)
      }} onSiteModeChange={frameProps.onSiteModeChange}
        onAssignment={mode => onAssignment(mode === "auto" ? assignColors(palette) : { ...palette, assignment: mode })} />
      <WebsiteContrast {...{ design, report, siteMode, onSettings, onAssignment, reviewContrast }} />
      {feedback}
      {vision !== "none" && (
        <div className="simulation-notice">
          <span><Eye aria-hidden="true" /> {VISION_MODES[vision]} simulation · Preview only</span>
          <Button type="button" size="compact" variant="outline" onClick={() => onPreviewChange({ ...previewControls, vision: "none" })}>
            Show original colors
          </Button>
        </div>
      )}
      <div className="website-editor" data-customizing={customizing}>
        <WebsiteCustomizer open={customizing} design={design} onSettings={onSettings} mode={siteMode}
          onFit={openFullscreen} onPlacement={onPlacement} onEditGradient={() => onOpenTool("gradients")} onPreviewHover={setPreviewHover}
          onClose={() => {
            setCustomizing(false)
            customizeButton.current.focus()
          }} />
        {customizing && <p className="subtle preview-overview">{design.viewport === "1080p" ? "Full HD" : design.viewport} overview · {width} px</p>}
        <PreviewFrame {...frameProps} height={height} liveGradientRef={liveGradientRef} liveFrame={owner.chat.frame} />
      </div>
      {fullscreen && <FullscreenPreview frameProps={frameProps} onClose={closeFullscreen} />}
      <div className="preview-grid">
        <TypographySettings design={design} onSettings={onSettings} />
        <div className="preview-settings">
          <fieldset className="role-settings">
            <legend>Color roles</legend>
            <p className="subtle role-note">
              {design.palette.assignment === "auto"
                ? "Smart Auto picks swatches and shades for readability. Assigning a swatch to a role switches to Manual."
                : "Manual keeps your role choices when you generate. Reset to Auto lets the website choose again."}
            </p>
            <div className="field role-mode">
              <label htmlFor="role-mode">Edit colors for</label>
              <NativeSelect id="role-mode" value={colorMode} onChange={(event) => onPreviewChange({ ...previewControls, colorMode: event.target.value, siteMode: undefined })}>
                <option value="palette">Base palette · {COLOR_MODES[designMode(design)]}</option>
                {Object.entries(COLOR_MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
            </div>
            <div className="settings-grid">
              {Object.entries(ROLE_LABELS).map(([role, label]) => (
                <div className="field" key={role}>
                  <label htmlFor={`role-${role}`}>{label}</label>
                  {colorMode === "palette" ? (
                    <>
                      <div className="color-select">
                        <i aria-hidden="true" style={{ background: baseColors[role] }} />
                        <NativeSelect id={`role-${role}`} value={shades[role] ? "shade" : roles[role]} className="hex"
                          aria-describedby={shades[role] ? role + "-shade" : undefined}
                          onChange={(event) => onRoleChange(role, Number(event.target.value))}>
                          {shades[role] && <option disabled value="shade">{baseColors[role]}</option>}
                          {colors.map((color, index) => <option key={index} value={index}>{index + 1} · {color}</option>)}
                        </NativeSelect>
                      </div>
                      {shades[role] && <span className="subtle" id={role + "-shade"}>Shade {shades[role]} of swatch {roles[role] + 1}</span>}
                    </>
                  ) : (
                    <div className="role-color">
                      <Input id={`role-${role}`} type="color" value={tokens[role].toLowerCase()} onChange={(event) => changeThemeColor(role, event.target.value)} />
                      <span className="hex">{tokens[role]}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {colorMode === "palette" && <CustomColor colorCount={colors.length} onAdd={onAddRoleColor} assignRole />}
            {colorMode !== "palette" && design.themes?.[mode] && (
              <Button className="role-action" type="button" variant="outline" size="compact" onClick={resetThemeColors}>Reset {COLOR_MODES[mode].toLowerCase()} colors</Button>
            )}
          </fieldset>

          <PreviewContrast design={design} preview={previewControls} onChange={onPreviewChange} onReview={() => onOpenTool("accessibility")} />
        </div>
      </div>
    </section>
  )
}

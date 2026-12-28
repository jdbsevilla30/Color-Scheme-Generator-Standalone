import { useMemo, useRef, useState } from "react"
import { Check, Expand, X } from "lucide-react"
import { CustomColor } from "@/components/custom-color"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { ROLE_LABELS, contrastRatio } from "@/lib/preview"

import { DesignToolbar, TypographySettings } from "@/components/design-settings"
import { FullscreenPreview, PreviewFrame } from "@/components/preview-frame"
import { COLOR_MODES, TEMPLATES, VIEWPORTS, designMode, resolveTokens } from "@/design/contract"
import { previewDocument } from "@/design/browser"

export function InterfacePreview({ design, onRoleChange, onAddRoleColor, onSettings, owner, onShare, onExport, onDownload, feedback }) {
  const [foreground, setForeground] = useState("text")
  const [background, setBackground] = useState("background")
  const [fullscreenMode, setFullscreenMode] = useState(null)
  const [colorMode, setColorMode] = useState("palette")
  const { colors, roles } = design.palette
  const mode = colorMode === "palette" ? designMode(design) : colorMode
  const source = useMemo(() => previewDocument(design, mode), [design, mode])
  const frame = useRef(null)
  const fullscreenButton = useRef(null)
  const width = VIEWPORTS[design.viewport]
  const title = TEMPLATES[design.template] + " preview"

  const tokens = resolveTokens(design.palette, mode, design.themes?.[mode])
  const preview = { ...tokens, buttonText: tokens["accent-foreground"] }
  const ratio = contrastRatio(preview[foreground], preview[background])
  const buttonRatio = contrastRatio(preview.buttonText, preview.accent)

  function openFullscreen() {
    const toggle = frame.current?.contentDocument?.getElementById("preview-dark-mode")
    setFullscreenMode(toggle ? (toggle.checked ? "dark" : "light") : mode)
  }

  function changeThemeColor(role, value) {
    onSettings({ themes: { ...design.themes, [mode]: { ...design.themes?.[mode], [role]: value.toUpperCase() } } })
  }

  function resetThemeColors() {
    const themes = { ...design.themes }
    delete themes[mode]
    onSettings({ themes })
  }

  return (
    <section className="preview-section" aria-labelledby="preview-title">
      <div className="section-header">
        <div>
          <h2 id="preview-title">Website preview</h2>
        </div>
        <Button ref={fullscreenButton} type="button" variant="outline" aria-haspopup="dialog" onClick={openFullscreen}><Expand /> Fullscreen</Button>
      </div>

      <DesignToolbar {...{ design, onSettings, owner, onShare, onExport, onDownload }} />
      {feedback}
      <PreviewFrame frameRef={frame} {...{ source, title, width }} />
      {fullscreenMode && <FullscreenPreview source={fullscreenMode === mode ? source : previewDocument(design, fullscreenMode)} {...{ title, width }} onClose={() => {
        setFullscreenMode(null)
        fullscreenButton.current?.focus({ preventScroll: true })
      }} />}
      <div className="preview-grid">
        <TypographySettings design={design} onSettings={onSettings} />
        <div className="preview-settings">
          <fieldset className="role-settings">
            <legend>Color roles</legend>
            <div className="field role-mode">
              <label htmlFor="role-mode">Edit colors for</label>
              <NativeSelect id="role-mode" value={colorMode} onChange={(event) => setColorMode(event.target.value)}>
                <option value="palette">Base palette</option>
                {Object.entries(COLOR_MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
            </div>
            <div className="settings-grid">
              {Object.entries(ROLE_LABELS).map(([role, label]) => (
                <div className="field" key={role}>
                  <label htmlFor={`role-${role}`}>{label}</label>
                  {colorMode === "palette" ? (
                    <NativeSelect id={`role-${role}`} value={roles[role]} onChange={(event) => onRoleChange(role, Number(event.target.value))} className="hex">
                      {colors.map((color, index) => <option key={index} value={index}>{index + 1} · {color}</option>)}
                    </NativeSelect>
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
              <Button className="role-action" type="button" variant="outline" size={null} onClick={resetThemeColors}>Reset {COLOR_MODES[mode].toLowerCase()} colors</Button>
            )}
          </fieldset>

          <fieldset className="contrast-settings">
            <legend>Text contrast ({COLOR_MODES[mode].toLowerCase()})</legend>
            <div className="settings-grid">
              <div className="field">
                <label htmlFor="contrast-foreground">Foreground</label>
                <NativeSelect id="contrast-foreground" value={foreground} onChange={(event) => setForeground(event.target.value)}>
                  {Object.entries({ ...ROLE_LABELS, buttonText: "Button text" }).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                </NativeSelect>
              </div>
              <div className="field">
                <label htmlFor="contrast-background">Against</label>
                <NativeSelect id="contrast-background" value={background} onChange={(event) => setBackground(event.target.value)}>
                  {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                </NativeSelect>
              </div>
            </div>
            <div className="contrast-output" aria-live="polite">
              <div className="contrast-summary">
                <strong>{ratio.toFixed(2)}:1</strong>
                <span className="hex subtle">{preview[foreground]} on {preview[background]}</span>
              </div>
              <div className="contrast-results">
                <ContrastResult text="Normal text" passed={ratio >= 4.5} />
                <ContrastResult text="Large text" passed={ratio >= 3} />
              </div>
            </div>
            <p className="subtle button-contrast">Button text <span className="hex">{preview.buttonText}</span> on <span className="hex">{preview.accent}</span> · {buttonRatio.toFixed(2)}:1</p>
          </fieldset>
        </div>
      </div>
    </section>
  )
}

function ContrastResult({ text, passed }) {
  return <span data-passes={passed}>{passed ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}{text} {passed ? "passes AA" : "fails AA"}</span>
}

import { useContext, useLayoutEffect, useRef, useState } from "react"
import { CloudProject } from "@/projects/context"
import { RadioGroup, Tabs } from "radix-ui"
import { ArrowUp, Ban, Check, RotateCcw, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { Tooltip } from "@/components/ui/tooltip"
import { WebsiteColor } from "@/components/website-color"
import { ILLUSTRATIONS, MARKS } from "@/design/artwork"
import { resolveTokens } from "@/design/contract"
import { COLOR_FIELDS, DEFAULT_LOGO_TINT, DEFAULT_OVERLAY_OPACITY, overlayEnabled, resolveElementColors } from "@/design/element-colors"
import { GRADIENT_TARGETS } from "@/lib/gradients"
import { buttonTextColor } from "@/lib/preview"
import {
  ALT_LIMIT, BUTTON_STYLES, CONTENT_FIELDS, DEFAULT_APPEARANCE, IMAGE_FITS, IMAGES, LOGOS, MAX_RADIUS, SPACING, resolveAppearance, resolvePageSettings,
} from "@/design/customization"
import { TEMPLATE_MODELS } from "@/design/templates"
import { prepareWebsiteImage, WEBSITE_IMAGE_ACCEPT } from "@/lib/website-images"

const PANELS = { content: "Text", media: "Media", appearance: "Style" }
const RESET_SCOPE = {
  content: "This clears your website name, headings, description, button and footer text, including their color choices.",
  media: "This removes uploaded artwork, image descriptions, logo and image choices, overlays and media colors. Pending uploads will stop.",
  appearance: "This restores spacing, button style, website options and element colors. Any active gradient will be turned off.",
}

function ResetTab({ tab, disabled, onReset, panel }) {
  const label = "Reset " + PANELS[tab].toLowerCase()
  return <Dialog>
    <DialogTrigger asChild>
      <Button type="button" variant="ghost" size="compact" disabled={disabled}><RotateCcw /> {label}</Button>
    </DialogTrigger>
    <DialogContent closeLabel="Close reset confirmation" onCloseAutoFocus={event => {
      if (!disabled) return
      event.preventDefault()
      panel.current?.querySelector('[aria-selected="true"]')?.focus()
    }}>
      <DialogTitle className="pr-10">{label}?</DialogTitle>
      <DialogDescription className="subtle">{RESET_SCOPE[tab]} The other tabs keep their settings.</DialogDescription>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="outline" data-dialog-focus>Cancel</Button>
        </DialogClose>
        <DialogClose asChild>
          <Button type="button" onClick={onReset} disabled={disabled}>Confirm reset</Button>
        </DialogClose>
      </div>
    </DialogContent>
  </Dialog>
}

function WebsiteOption({ label, checked, onChange }) {
  return <label className="website-option">
    <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
    {label}
  </label>
}

function TextField({ name, label, limit, value = "", fallback, onChange, color = null }) {
  const id = "website-" + name
  const props = {
    id, placeholder: fallback, value, maxLength: limit, autoComplete: "off",
    onChange: event => onChange(event.target.value),
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="website-copy-field">
        {name === "description"
          ? <textarea {...props} rows={3} className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
          : <Input {...props} />}
        {color}
      </div>
      {value.length >= limit - 10 && <span className="subtle" role="status">{limit - value.length} characters left</span>}
    </div>
  )
}

function TextSettings({ design, onSettings, colorControl }) {
  const model = TEMPLATE_MODELS[design.template]
  const content = design.content ?? {}
  const defaults = resolvePageSettings(model, { content: { siteName: content.siteName } }).fields

  function field(key) {
    if (!Object.hasOwn(defaults, key)) return null
    return <TextField key={key} name={key} {...CONTENT_FIELDS[key]} value={content[key]} fallback={defaults[key]}
      color={colorControl(key === "buttonLabel" ? "buttonText" : key)}
      onChange={value => onSettings({ content: { ...content, [key]: value } })} />
  }

  return (
    <>
      <p className="subtle">Select a swatch to edit its color. Clear a field to use the template text.</p>
      {["siteName", "heading", "description", "buttonLabel"].map(field)}
      <details className="customizer-sections">
        <summary>Sections and footer</summary>
        {["section1", "section2", "section3", "footer"].map(field)}
      </details>
    </>
  )
}

// Thumbnails share the fixed vector paths used in the exported page.
function thumbnail(svg, tokens) {
  const drawing = svg.replace(/var\(--site-([a-z-]+)\)/g, (_, role) => tokens[role])
  return "data:image/svg+xml," + encodeURIComponent(drawing)
}

// Own requests above the tab panels so changing tabs never drops a selection.
function useWebsiteImage(slot, onSettings) {
  const request = useRef(0)
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const key = slot + "Upload"

  useLayoutEffect(() => () => { request.current++ }, [])

  function update(patch) {
    // A logo and photo may finish decoding in either order.
    onSettings(current => ({ media: { ...current.media, ...patch } }))
  }

  function cancel() {
    request.current++
    setPending(false)
    setError("")
  }

  function select(value) {
    cancel()
    update({ [slot]: value, [key]: undefined, ...(slot === "image"
      ? { imageAlt: undefined, imageFit: undefined } : { logoTintOpacity: undefined }) })
  }

  async function importFile(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ""
    const current = ++request.current
    setError("")
    setPending(true)
    try {
      const data = await prepareWebsiteImage(file, slot)
      if (request.current === current) update({ [key]: data, ...(slot === "image" && { imageAlt: undefined }) })
    } catch (error) {
      if (request.current === current) setError(error.message)
    } finally {
      if (request.current === current) setPending(false)
    }
  }

  return { slot, error, pending, cancel, select, update, importFile }
}

function MediaPicker({ picker, design, tokens }) {
  const cloud = useContext(CloudProject)
  const fileInput = useRef(null)
  const { slot, error, pending, select, update, importFile } = picker
  const logo = slot === "logo"
  const label = logo ? "Logo" : "Hero image"
  const options = logo ? LOGOS : IMAGES
  const drawings = logo ? MARKS : ILLUSTRATIONS
  const media = design.media ?? {}
  const preset = media[slot] ?? TEMPLATE_MODELS[design.template][slot]
  const upload = media[slot + "Upload"]
  const id = "website-" + slot

  return (
    <div className="media-picker">
      <div className="media-heading">
        <span id={id} className="field-label">{label}</span>
        <span className="subtle">{upload ? "Your upload" : options[preset]}</span>
      </div>
      <RadioGroup.Root aria-labelledby={id} className={"media-options media-" + slot}
        value={upload ? "upload" : preset} onValueChange={select}>
        {Object.entries(options).map(([value, title]) => (
          <Tooltip label={title} key={value}>
            <RadioGroup.Item value={value} aria-label={title}>
              {value === "none" ? <Ban aria-hidden="true" /> : value === "monogram" ? <b aria-hidden="true">Aa</b>
                : <img alt="" src={thumbnail(drawings[value], tokens)} />}
              <RadioGroup.Indicator><Check /></RadioGroup.Indicator>
            </RadioGroup.Item>
          </Tooltip>
        ))}
      </RadioGroup.Root>
      {!cloud && <div className="upload-actions">
        {upload && <img src={upload} alt="" className="upload-sample" />}
        <input type="file" hidden ref={fileInput} accept={WEBSITE_IMAGE_ACCEPT} aria-label={"Choose " + label.toLowerCase()} onChange={importFile} />
        <Button type="button" size="compact" variant="outline" onClick={() => fileInput.current.click()}
          aria-label={(upload ? "Replace " : "Upload ") + label.toLowerCase()}>
          <Upload /> {upload ? "Replace" : "Upload " + label.toLowerCase()}
        </Button>
        {upload && <Button type="button" size="compact" variant="ghost" aria-label={"Remove uploaded " + label.toLowerCase()}
          onClick={() => select(media[slot])}>Remove</Button>}
      </div>}
      {pending && <p role="status" className="subtle">Preparing {label.toLowerCase()}…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {!logo && upload && <>
        <div className="field">
          <label htmlFor="website-image-fit">Image fit</label>
          <NativeSelect id="website-image-fit" value={media.imageFit ?? "cover"}
            onChange={event => update({ imageFit: event.target.value })}>
            {Object.entries(IMAGE_FITS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </NativeSelect>
        </div>
        <TextField name="imageAlt" label="Image description" limit={ALT_LIMIT}
          value={media.imageAlt} fallback="Leave blank for decorative images" onChange={imageAlt => update({ imageAlt })} />
      </>}
    </div>
  )
}

function MediaColors({ design, colorControl, onSettings }) {
  const model = TEMPLATE_MODELS[design.template]
  const noImage = !design.media?.imageUpload && (design.media?.image ?? model.image) === "none"
  const noLogo = !design.media?.logoUpload && (design.media?.logo ?? model.logo) === "none"
  const uploadedLogo = design.media?.logoUpload
  const overlay = overlayEnabled(design)

  function opacity(field, label, fallback) {
    const value = design.media?.[field] ?? fallback
    return <div className="field">
      <label htmlFor={field}>{label}</label>
      <div className="type-range">
        <Input id={field} type="range" min={0} max={100} step={1} value={value} aria-valuetext={value + "%"}
          onChange={event => onSettings({ media: { ...design.media, [field]: event.target.valueAsNumber } })} />
        <span className="hex" aria-hidden="true">{value}%</span>
      </div>
    </div>
  }
  return (
    <div className="element-group">
      <h3 className="field-label">Media colors</h3>
      <div className="element-grid">
        {colorControl("logo", noLogo ? "Choose a logo above to see this color."
          : uploadedLogo ? "Tints the uploaded logo. Reset the color to restore the original." : undefined)}
        {colorControl("illustration", "Changes the accent in the built-in illustrations.")}
        {colorControl("imageBackground", "Fills illustration backgrounds, transparent areas and the space around fitted images.")}
      </div>
      {uploadedLogo && design.elementColors?.logo !== undefined && opacity("logoTintOpacity", "Logo tint opacity", DEFAULT_LOGO_TINT)}
      <div className="overlay-option">
        <WebsiteOption label="Image overlay" checked={overlay}
          onChange={overlayEnabled => onSettings({ media: { ...design.media, overlayEnabled } })} />
        {overlay && colorControl("imageOverlay", "Adds a tint over the hero image.")}
      </div>
      {overlay && noImage && <p className="subtle">Choose a hero image above to see the overlay.</p>}
      {overlay && opacity("overlayOpacity", "Overlay opacity", DEFAULT_OVERLAY_OPACITY)}
    </div>
  )
}

function StyleSettings({ design, onSettings, colorControl, colors, onPlacement, onEditGradient }) {
  const { radius, spacing, buttonStyle, roundedCorners, cardBorders, shadows, showThemeSwitch } = resolveAppearance(design.appearance)
  const change = patch => onSettings({ appearance: { ...design.appearance, ...patch } })

  return (
    <>
      <fieldset className="website-options">
        <legend className="field-label">Website options</legend>
        <WebsiteOption label="Enable gradient" checked={Boolean(design.gradient)} onChange={onPlacement} />
        {design.gradient && <div className="placement-options">
          <NativeSelect aria-label="Gradient placement" value={design.gradient.target}
            onChange={event => onPlacement(true, event.target.value)}>
            {Object.entries(GRADIENT_TARGETS).map(([value, { label }]) =>
              <option key={value} value={value} disabled={value === "buttons" && design.template === "dashboard"}>{label}</option>)}
          </NativeSelect>
          <Button type="button" size="compact" variant="outline" onClick={onEditGradient}>
            Edit gradient <ArrowUp />
          </Button>
        </div>}
        <WebsiteOption label="Enable shadows" checked={shadows} onChange={shadows => change({ shadows })} />
        <WebsiteOption label="Rounded corners" checked={roundedCorners}
          onChange={roundedCorners => change({ roundedCorners, radius: radius || DEFAULT_APPEARANCE.radius })} />
        {roundedCorners && <div className="type-range radius-option">
          <Input type="range" aria-label="Border radius" id="website-radius" min={1} max={MAX_RADIUS} step={1} value={radius}
            aria-valuetext={radius + " pixels"} onChange={event => change({ radius: event.target.valueAsNumber })} />
          <span className="hex" aria-hidden="true">{radius}px</span>
        </div>}
        <WebsiteOption label="Card borders" checked={cardBorders} onChange={cardBorders => change({ cardBorders })} />
        <WebsiteOption label="Show dark mode switch" checked={showThemeSwitch} onChange={showThemeSwitch => change({ showThemeSwitch })} />
      </fieldset>
      <div className="field">
        <label htmlFor="website-spacing">Spacing</label>
        <NativeSelect id="website-spacing" value={spacing} onChange={event => change({ spacing: event.target.value })}>
          {Object.entries(SPACING).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </NativeSelect>
      </div>
      <div className="field">
        <span className="field-label" id="button-style">Button style</span>
        <RadioGroup.Root value={buttonStyle} onValueChange={buttonStyle => change({
          buttonStyle, ...(buttonStyle === "raised" && { shadows: true }),
        })}
          style={/** @type {import("react").CSSProperties} */ ({ "--sample-button": colors.button, "--sample-ink": buttonTextColor(colors.button) })}
          aria-labelledby="button-style" className="button-options">
          {Object.entries(BUTTON_STYLES).map(([id, label]) => (
            <RadioGroup.Item value={id} key={id}><span>{label}</span></RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        {!TEMPLATE_MODELS[design.template].defaults.buttonLabel &&
          <p className="subtle">This template has no buttons. Your choice carries over to other templates.</p>}
      </div>
      <div className="element-group">
        <h3 className="field-label">Element colors</h3>
        <div className="element-grid">
          {colorControl("button", buttonStyle === "outline" ? "Outline buttons use this color for their border." : undefined)}
          {colorControl("buttonHover", "Applies when a button is hovered or focused with the keyboard.")}
          {colorControl("border")}
          {colorControl("card")}
        </div>
      </div>
      <div className="element-group">
        <h3 className="field-label">Background colors</h3>
        <div className="element-grid">
          {colorControl("page")}
          {colorControl("header")}
          {colorControl("hero")}
          {["section1", "section2", "section3"].map(key => TEMPLATE_MODELS[design.template].defaults[key] &&
            colorControl(key + "Background", design.content?.[key] || TEMPLATE_MODELS[design.template].defaults[key]))}
          {colorControl("footerBackground")}
        </div>
      </div>
    </>
  )
}

export function WebsiteCustomizer({ open, design, mode, onSettings, onClose, onFit, onPlacement, onEditGradient, onPreviewHover }) {
  const cloud = useContext(CloudProject)
  const [tab, setTab] = useState("content")
  const logo = useWebsiteImage("logo", onSettings)
  const image = useWebsiteImage("image", onSettings)
  const panel = useRef(null)
  const lastControl = useRef(null)
  const changed = Object.values(design[tab] ?? {}).some(value => value !== undefined && value !== "") ||
    Object.keys(COLOR_FIELDS[tab]).some(field => design.elementColors?.[field] !== undefined) ||
    (tab === "media" && (logo.pending || image.pending || logo.error || image.error)) ||
    (tab === "appearance" && design.gradient)
  const tokens = resolveTokens(design.palette, mode, design.themes?.[mode])
  const colors = resolveElementColors(design, tokens)
  const artTokens = { ...tokens, accent: colors.illustration, surface: colors.imageBackground,
    "accent-foreground": buttonTextColor(colors.illustration) }

  function changeColor(field, source) {
    onSettings(current => {
      const next = { ...current.elementColors }
      if (source === undefined) delete next[field]
      else next[field] = source
      const patch = { elementColors: Object.keys(next).length ? next : undefined }
      if (source === undefined && field === "imageOverlay") {
        // A legacy overlay was enabled by its color alone. Reset the tint
        // without removing the open picker or turning the option off.
        patch.media = { ...current.media, overlayEnabled: true, overlayOpacity: undefined }
      } else if (source === undefined && field === "logo" && current.media?.logoTintOpacity !== undefined) {
        patch.media = { ...current.media, logoTintOpacity: undefined }
      }
      return patch
    })
  }

  // A single ratio is meaningful only when the text sits on a solid fill.
  function contrastSample(field) {
    const target = design.gradient?.target
    const button = field === "buttonHover" || field === "button" || field === "buttonText"
    if (button && TEMPLATE_MODELS[design.template].defaults.buttonLabel) {
      if (field === "buttonHover" && (design.palette.assignment || design.elementColors?.buttonHover !== undefined)) return [colors.hoverText, colors.buttonHover]
      if (target !== "buttons") return [colors.buttonText, colors.buttonFill]
    }
    const fill = {
      siteName: "header", heading: "hero", description: "hero", footer: "footerBackground",
      section1: "section1Background", section2: "section2Background", section3: "section3Background",
    }[field]
    if (!fill || (fill === "hero" && target === "hero")) return
    if (target === "page" && design.elementColors?.[fill] === undefined && fill !== "header" && fill !== "footerBackground") return
    return [colors[field], colors[fill]]
  }

  function colorControl(field, note) {
    return <WebsiteColor key={field} label={COLOR_FIELDS[tab][field]} compact={tab === "content" || field === "imageOverlay"}
      {...{ field, design, note, onPreviewHover }} onClearPlacement={() => onPlacement(false)} color={colors[field]}
      sample={contrastSample(field)} onChange={source => changeColor(field, source)} />
  }

  function resetTab() {
    if (tab === "appearance" && design.gradient) onPlacement(false)
    if (tab === "media") {
      logo.cancel()
      image.cancel()
    }
    const next = { ...design.elementColors }
    for (const field of Object.keys(COLOR_FIELDS[tab])) delete next[field]
    onSettings({ [tab]: undefined, elementColors: Object.keys(next).length ? next : undefined })
  }

  useLayoutEffect(() => {
    if (!open) return
    panel.current.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true })
    if (panel.current.getBoundingClientRect().top > window.innerHeight / 2) {
      document.getElementById("preview-title").scrollIntoView({ block: "start" })
    }
  }, [open])

  return (
    <aside ref={panel} className="website-customizer preview-settings" id="website-customizer" hidden={!open} aria-label="Customize website"
      onBlurCapture={event => {
        const target = event.target
        if (event.currentTarget.contains(target) && target.closest('[role="tabpanel"]')) {
          lastControl.current = { target, scrollY: window.scrollY }
        }
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && !event.defaultPrevented && event.target instanceof Node && event.currentTarget.contains(event.target)) onClose()
      }}>
      {open && <Tabs.Root value={tab} onValueChange={next => {
        lastControl.current = null
        setTab(next)
      }}>
        <Tabs.List className="tool-tabs" aria-label="Website settings">
          {Object.entries(PANELS).map(([id, label]) => <Tabs.Trigger key={id} value={id}>{label}</Tabs.Trigger>)}
        </Tabs.List>
        <Tabs.Content value="content"><TextSettings {...{ design, onSettings, colorControl }} /></Tabs.Content>
        <Tabs.Content value="media">
          <MediaPicker picker={logo} design={design} tokens={{ ...tokens, accent: colors.logo ?? tokens.accent }} />
          <MediaPicker picker={image} design={design} tokens={artTokens} />
          <MediaColors {...{ design, onSettings, colorControl }} />
          <p className="subtle">{cloud
            ? "Cloud projects use preset artwork. Create a project on this device to add your own images."
            : "PNG, JPEG or WebP up to 12 MB. Uploads stay in local projects, sessions and exports. Preview links use the selected presets."}</p>
        </Tabs.Content>
        <Tabs.Content value="appearance"><StyleSettings {...{ design, onSettings, colorControl, colors, onPlacement, onEditGradient }} /></Tabs.Content>
        <div className="customizer-actions">
          <ResetTab tab={tab} disabled={!changed} onReset={resetTab} panel={panel} />
          <Button type="button" className="fit-preview" size="compact" variant="outline" aria-haspopup="dialog"
            onClick={event => {
              const previous = lastControl.current
              if (previous?.target.isConnected) onFit(previous.target, previous.scrollY)
              else onFit(event.currentTarget)
            }}>Fit to screen</Button>
          <Button type="button" size="compact" onClick={onClose}>Done</Button>
        </div>
      </Tabs.Root>}
    </aside>
  )
}

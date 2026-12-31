import { useLayoutEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { gradientRule } from "@/design/render"
import { gradientBackground } from "@/lib/gradients"

export function PreviewFrame({ source, settings, artwork, colorCss, title, width, height: fixedHeight, gradient, colors, vision, tint, liveGradientRef, siteMode, onSiteModeChange, liveFrame = undefined, fullscreen = false, onEscape = undefined }) {
  const panel = useRef(null)
  const [loaded, setLoaded] = useState(null)
  // Disconnect the old body's observer before srcDoc navigation removes it.
  // Only the document that finished loading this source may receive edits.
  const site = loaded?.source === source ? loaded.site : null
  const [availableWidth, setAvailableWidth] = useState(width)
  const [contentHeight, setContentHeight] = useState(1)
  const height = fixedHeight ?? contentHeight
  const scale = Math.min(1, availableWidth / width)

  useLayoutEffect(() => {
    if (!site) return
    site.querySelector(".wordmark .logo")?.remove()
    site.querySelector(".hero-art")?.remove()
    if (!artwork) return
    // Only template SVGs and validated raster data URLs from previewArtwork.
    const assets = new DOMParser().parseFromString(artwork, "text/html")
    const logo = assets.querySelector(".logo")
    const hero = assets.querySelector(".hero-art")
    if (logo) site.querySelector(".wordmark").prepend(logo)
    if (hero) site.querySelector(".hero").append(hero)
  }, [site, artwork])

  useLayoutEffect(() => {
    if (!site) return
    const { fields, variables, buttonStyle, imageAlt, showThemeSwitch } = settings
    const root = site.documentElement
    root.dataset.buttonStyle = buttonStyle
    root.dataset.shadows = settings.shadowScope
    // Keep the checkbox in this live document so the editor can still
    // change its theme without navigating the iframe or losing form input.
    const themeControl = site.querySelector(".preview-theme")
    if (themeControl) themeControl.hidden = !showThemeSwitch
    for (const [key, value] of Object.entries(variables)) root.style.setProperty("--" + key, value)
    site.title = fields.siteName
    for (const element of site.querySelectorAll("[data-edit]")) {
      const text = fields[element.dataset.edit]
      if (text !== undefined && element.textContent !== text) element.textContent = text
    }
    const image = site.querySelector(".hero-art img")
    if (image) {
      image.alt = imageAlt
      image.dataset.fit = settings.imageFit
    }
  }, [site, settings, artwork])

  useLayoutEffect(() => {
    if (!site || !colorCss) return
    const style = site.createElement("style")
    style.textContent = colorCss
    site.head.append(style)
    return () => style.remove()
  }, [site, colorCss])

  // The editor can paint a drag without reloading srcDoc, losing form state
  // or writing intermediate positions to the saved session.
  useLayoutEffect(() => {
    if (!site || !gradient) return
    const style = site.createElement("style")
    style.textContent = gradientRule(gradient.target, "var(--site-gradient)")
    site.head.append(style)
    const root = site.documentElement.style
    root.setProperty("--site-gradient-tint", tint)
    const paint = (draft = gradient) => root.setProperty("--site-gradient", gradientBackground(draft, colors, vision))
    paint()
    if (liveGradientRef) liveGradientRef.current = paint
    return () => {
      if (liveGradientRef) liveGradientRef.current = null
      root.removeProperty("--site-gradient")
      root.removeProperty("--site-gradient-tint")
      style.remove()
    }
  }, [site, gradient, colors, vision, tint, liveGradientRef])

  useLayoutEffect(() => {
    if (fullscreen) return
    const element = panel.current
    const measure = () => {
      if (element.clientWidth > 0) setAvailableWidth(element.clientWidth)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [fullscreen])

  useLayoutEffect(() => {
    const toggle = site?.getElementById("preview-dark-mode")
    if (!toggle) return
    toggle.checked = siteMode === "dark"
    const change = () => onSiteModeChange(toggle.checked ? "dark" : "light")
    toggle.addEventListener("change", change)
    return () => toggle.removeEventListener("change", change)
  }, [site, siteMode, onSiteModeChange])

  useLayoutEffect(() => {
    if (!site || fullscreen) return
    const { documentElement, body, defaultView } = site
    documentElement.setAttribute("data-embedded-preview", fixedHeight ? "fixed" : "auto")
    if (fixedHeight || !defaultView) return

    const measure = () => setContentHeight(Math.max(1, Math.ceil(body.getBoundingClientRect().height)))
    // The browser can discard the iframe before React unmounts the editor.
    // Owning the observer in the iframe keeps its lifetime tied to that page.
    const observer = new defaultView.ResizeObserver(measure)
    observer.observe(body)
    measure()
    return () => observer.disconnect()
  }, [site, fixedHeight, fullscreen])

  function prepareFrame(event) {
    const site = event.currentTarget.contentDocument
    if (!site?.body) return
    setLoaded({ site, source })
    if (fullscreen) {
      site.documentElement.setAttribute("data-fullscreen-preview", "")
      site.addEventListener("keydown", (key) => {
        if (key.key === "Escape") {
          key.preventDefault()
          onEscape()
        }
      })
    }
  }

  return (
    <div className="site-viewport" id={fullscreen ? undefined : "website-viewport"} data-fullscreen={fullscreen} ref={panel}
      style={fullscreen ? undefined : /** @type {import("react").CSSProperties} */ ({ "--preview-width": `${width}px`, "--preview-height": `${height}px`, "--preview-scale": scale })}>
      <div className="site-viewport-stage">
        <iframe ref={liveFrame} title={title} sandbox="allow-same-origin" width={fullscreen ? undefined : width}
          height={fullscreen ? undefined : height} srcDoc={source} onLoad={prepareFrame} />
      </div>
    </div>
  )
}

export function FullscreenPreview({ onClose, frameProps }) {
  const dialog = useRef(null)
  const closeButton = useRef(null)

  useLayoutEffect(() => {
    const element = dialog.current
    const root = document.documentElement
    root.style.setProperty("--preview-scrollbar-width", `${window.innerWidth - root.clientWidth}px`)
    element.showModal()
    closeButton.current.focus()
    return () => { root.style.removeProperty("--preview-scrollbar-width") }
  }, [])

  function close() {
    dialog.current.close()
  }

  return (
    <dialog className="preview-fullscreen" ref={dialog} aria-labelledby="fullscreen-preview-title" onClose={onClose}>
      <h2 className="sr-only" id="fullscreen-preview-title">{frameProps.title}</h2>
      <PreviewFrame {...frameProps} title={frameProps.title + " · Fullscreen"} fullscreen onEscape={close} />
      <Button ref={closeButton} className="preview-fullscreen-close" type="button" variant="ghost" size="icon" aria-label="Close fullscreen preview" onClick={close}>
        <X aria-hidden="true" className="text-white" strokeWidth={5} />
        <X aria-hidden="true" className="text-black" />
      </Button>
    </dialog>
  )
}

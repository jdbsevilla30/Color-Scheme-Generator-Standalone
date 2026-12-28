import { useLayoutEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"

/** @param {{frameRef?: import("react").Ref<HTMLIFrameElement>, source: string, title: string, width: number, fullscreen?: boolean, onEscape?: () => void}} props */
export function PreviewFrame({ frameRef, source, title, width, fullscreen = false, onEscape }) {
  const panel = useRef(null)
  const documentObserver = useRef(null)
  const [availableWidth, setAvailableWidth] = useState(width)
  const [height, setHeight] = useState(1)
  const scale = Math.min(1, availableWidth / width)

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

  useLayoutEffect(() => () => documentObserver.current?.disconnect(), [])

  function prepareFrame(event) {
    const site = event.currentTarget.contentDocument
    if (!site?.body) return
    if (fullscreen) {
      site.documentElement.setAttribute("data-fullscreen-preview", "")
      site.addEventListener("keydown", (key) => {
        if (key.key === "Escape") {
          key.preventDefault()
          onEscape()
        }
      })
      return
    }

    site.documentElement.setAttribute("data-embedded-preview", "")
    documentObserver.current?.disconnect()
    const measure = () => setHeight(Math.max(1, Math.ceil(site.body.getBoundingClientRect().height)))
    documentObserver.current = new ResizeObserver(measure)
    documentObserver.current.observe(site.body)
    measure()
  }

  return (
    <div className="site-viewport" id={fullscreen ? undefined : "website-viewport"} data-fullscreen={fullscreen} ref={panel}
      style={fullscreen ? undefined : /** @type {import("react").CSSProperties} */ ({ "--preview-width": `${width}px`, "--preview-height": `${height}px`, "--preview-scale": scale })}>
      <div className="site-viewport-stage">
        <iframe ref={frameRef} title={title} sandbox="allow-same-origin" width={fullscreen ? undefined : width}
          height={fullscreen ? undefined : height} srcDoc={source} onLoad={prepareFrame} />
      </div>
    </div>
  )
}

export function FullscreenPreview({ source, title, width, onClose }) {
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
      <h2 className="sr-only" id="fullscreen-preview-title">{title}</h2>
      <PreviewFrame {...{ source, title, width }} fullscreen onEscape={close} />
      <Button ref={closeButton} className="preview-fullscreen-close" type="button" variant="ghost" size="icon" aria-label="Close fullscreen preview" onClick={close}>
        <X aria-hidden="true" className="text-white" strokeWidth={5} />
        <X aria-hidden="true" className="text-black" />
      </Button>
    </dialog>
  )
}

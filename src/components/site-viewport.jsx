import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { previewDocument } from "@/design/preview-document"
import { TEMPLATES, VIEWPORTS } from "@/design/contract"

const PREVIEW_HEIGHT = 600

export function SiteViewport({ design, deterrents, chat }) {
  const viewport = useRef(null)
  const frame = chat.frame
  const inspect = Boolean(deterrents?.contextMenu || deterrents?.shortcuts || chat.model.info?.people)
  const { width, height = PREVIEW_HEIGHT } = VIEWPORTS[design.viewport]
  const [available, setAvailable] = useState(width)
  const source = useMemo(() => previewDocument(design), [design])
  const scale = Math.max(0.7, Math.min(1, available / width))

  useLayoutEffect(() => {
    const region = viewport.current
    const measure = () => setAvailable(region.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    measure()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!deterrents?.contextMenu && !deterrents?.shortcuts) return
    const iframe = frame.current
    const region = viewport.current
    let frameDocument
    const menu = (event) => {
      if (deterrents.contextMenu && !event.target.closest?.("input, textarea, [contenteditable]")) event.preventDefault()
    }
    const shortcut = (event) => {
      if (!deterrents.shortcuts || event.target.closest?.("input, textarea, [contenteditable]")) return
      if (event.key === "F12" || ((event.ctrlKey || event.metaKey) && (event.shiftKey || event.altKey) && /^[ijc]$/i.test(event.key))) event.preventDefault()
    }
    function listen(target, method) {
      target?.[method]("contextmenu", menu)
      target?.[method]("keydown", shortcut)
    }
    function loaded() {
      listen(frameDocument, "removeEventListener")
      frameDocument = iframe.contentDocument
      listen(frameDocument, "addEventListener")
    }
    listen(region, "addEventListener")
    iframe.addEventListener("load", loaded)
    loaded()
    return () => {
      listen(region, "removeEventListener")
      listen(frameDocument, "removeEventListener")
      iframe.removeEventListener("load", loaded)
    }
  }, [deterrents, inspect])

  return <div ref={viewport} className="site-viewport live-site-viewport" tabIndex={0} role="region" aria-label="Scrollable website preview">
    <div className="site-viewport-stage" style={{ width: width * scale, height: height * scale }}>
      <iframe
        key={String(inspect)}
        ref={frame}
        title={TEMPLATES[design.template] + " preview"}
        sandbox={inspect ? "allow-same-origin" : ""}
        referrerPolicy="no-referrer"
        width={width}
        height={height}
        srcDoc={source}
        style={{ transform: `scale(${scale})` }}
      />
    </div>
  </div>
}

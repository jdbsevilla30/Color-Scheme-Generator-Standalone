import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { previewDocument } from "@/design/preview-document"
import { TEMPLATES, VIEWPORTS } from "@/design/contract"

export function SiteViewport({ design, deterrents, chat, matchEditor }) {
  const viewport = useRef(null)
  const frame = chat.frame
  const inspect = Boolean(deterrents?.contextMenu || deterrents?.shortcuts || chat.model.info?.people)
  const { width, height } = VIEWPORTS[design.viewport]
  const [available, setAvailable] = useState(null)
  const source = useMemo(() => previewDocument(design), [design])

  useLayoutEffect(() => {
    if (!matchEditor) return
    const region = viewport.current
    const measure = () => setAvailable({ width: region.clientWidth, height: region.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    measure()
    return () => observer.disconnect()
  }, [matchEditor])

  // Let the website use the viewer's native breakpoints. Scale only when
  // the viewer explicitly wants to inspect the editor's device dimensions.
  let size
  if (matchEditor && available?.width && available.height) {
    const scale = Math.min(1, available.width / width, height ? available.height / height : 1)
    size = { height: height ? undefined : available.height / scale, transform: "scale(" + scale + ")" }
  }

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

  return <div ref={viewport} className="live-site-viewport" role="region" aria-label="Scrollable website preview">
    <iframe
      key={String(inspect)}
      ref={frame}
      title={TEMPLATES[design.template] + " preview"}
      sandbox={inspect ? "allow-same-origin" : ""}
      referrerPolicy="no-referrer"
      width={width}
      height={height}
      srcDoc={source}
      style={size ?? { width: "100%", height: "100%" }}
    />
  </div>
}

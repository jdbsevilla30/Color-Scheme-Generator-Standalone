import { useLayoutEffect, useMemo, useRef, useState } from "react"
import font from "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline"
import stylesheet from "@/design/site.css?raw"
import { TEMPLATES, VIEWPORTS } from "@/design/contract"
import { NativeSelect } from "@/components/ui/native-select"
import { fontFace, renderWebsite, siteDocument, usesBundledFont } from "@/design/render"
import { previewDesign } from "./model"

const dates = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export function Stamp({ at }) {
  return <time dateTime={new Date(at).toISOString()}>{dates.format(at)}</time>
}

export function Strip({ colors, decorative = false }) {
  return <span className="history-strip project-strip" role="img" aria-hidden={decorative} aria-label={colors.join(", ")}>
    {colors.map((color, i) => <i key={i} style={{ backgroundColor: color }} />)}
  </span>
}

export function ProjectPreview({ snapshot }) {
  const frame = useRef(null)
  const { template, viewport } = snapshot.design
  const savedWidth = VIEWPORTS[viewport].width
  const [available, setAvailable] = useState(savedWidth)
  const [size, setSize] = useState(() => window.matchMedia("(max-width: 700px)").matches ? "fit" : "original")
  const width = size === "fit" ? Math.max(320, available) : size === "phone" ? 375 : savedWidth
  const source = useMemo(() => {
    const design = previewDesign(snapshot)
    const website = renderWebsite(design, stylesheet)
    return siteDocument(website, { inlineCss: (usesBundledFont(design) ? fontFace(font) : "") + website.css })
  }, [snapshot])
  useLayoutEffect(() => {
    const measure = () => setAvailable(frame.current.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(frame.current)
    measure()
    return () => observer.disconnect()
  }, [])
  const scale = Math.min(1, Math.max(1, available) / width)
  return <div className="project-frame">
    <div className="project-frame-controls">
      <span className="subtle">{TEMPLATES[template]}</span>
      <NativeSelect aria-label="Review width" value={size} onChange={event => setSize(event.target.value)}>
        <option value="original">Project · {savedWidth} px</option>
        <option value="fit">Fit to screen</option>
        <option value="phone">Mobile · 375 px</option>
      </NativeSelect>
    </div>
    <div className="project-preview" ref={frame}>
      <iframe sandbox="" referrerPolicy="no-referrer" title={TEMPLATES[template] + " project preview"} srcDoc={source}
        width={width} style={{ height: (100 / scale) + "%", transform: "scale(" + scale + ")" }} />
    </div>
  </div>
}

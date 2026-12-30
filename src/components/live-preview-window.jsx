import { useEffect, useRef, useState } from "react"
import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { previewDocument } from "@/design/preview-document"
import { TEMPLATES, VIEWPORTS } from "@/design/contract"

function updatePreview({ document, frame }, design) {
  const name = TEMPLATES[design.template]
  document.title = name + " · Live preview"
  frame.title = name + " preview"
  const { width, height } = VIEWPORTS[design.viewport]
  frame.width = String(width)
  frame.style.height = height ? height + "px" : "100dvh"
  frame.srcdoc = previewDocument(design)
}

export function LivePreviewWindow({ design }) {
  const preview = useRef(null)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    if (preview.current && !preview.current.window.closed) updatePreview(preview.current, design)
  }, [design])

  function openPreview() {
    if (preview.current && !preview.current.window.closed) {
      preview.current.window.focus()
      return
    }

    const { width } = VIEWPORTS[design.viewport]
    const popup = window.open("about:blank", "_blank", `popup,width=${Math.max(480, width)},height=850`)
    setBlocked(!popup)
    if (!popup) return

    popup.opener = null
    const { document } = popup
    document.documentElement.lang = "en"
    const style = document.createElement("style")
    style.textContent = "body { margin: 0; background: #ececee; } iframe { display: block; margin-inline: auto; border: 0; }"
    document.head.append(style)

    const frame = document.createElement("iframe")
    frame.setAttribute("sandbox", "")
    updatePreview({ document, frame }, design)
    document.body.append(frame)
    preview.current = { window: popup, document, frame }
    popup.focus()
  }

  return <>
    <Button type="button" variant="outline" onClick={openPreview}><ExternalLink /> Open live preview</Button>
    {blocked && <p className="field-error" role="status">Allow pop-ups for this site, then choose Open live preview again.</p>}
  </>
}

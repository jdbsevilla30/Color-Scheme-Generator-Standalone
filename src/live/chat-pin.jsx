import { useLayoutEffect, useRef, useState } from "react"
import { MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NativeSelect } from "@/components/ui/native-select"
import { TARGETS, targetLabel } from "./chat-protocol"

const selectable = Object.values(TARGETS).map(([selector]) => selector).join(", ")

function elements(site, template) {
  const positions = new Map()
  for (const [kind, [selector]] of Object.entries(TARGETS)) {
    site.querySelectorAll(selector).forEach((element, index) => {
      if (!positions.has(element)) positions.set(element, { template, kind, index })
    })
  }
  return positions
}

// All interaction runs in the parent. Neither preview allows scripts. The
// iframe may navigate again while the owner changes the live design.
export function ChatPin({ frame, template, pin, onFinish }) {
  const [choices, setChoices] = useState([])
  const [missing, setMissing] = useState(false)
  const callback = useRef(onFinish)
  callback.current = onFinish
  const lookup = pin.target
  useLayoutEffect(() => {
    const iframe = frame.current
    if (!iframe) return
    let cleanup
    const escape = event => {
      if (event.key === "Escape") {
        event.preventDefault()
        callback.current()
      }
    }
    function load() {
      cleanup?.()
      const site = iframe.contentDocument
      if (!site?.body || site.querySelector("main")?.dataset.template !== template) {
        setMissing(true)
        return
      }
      const available = elements(site, template)
      const style = site.createElement("style")
      style.textContent = "[data-live-pin] { outline: 3px solid #8555f6 !important; outline-offset: 3px !important; box-shadow: 0 0 0 7px #ffffffeb !important; }" +
        (lookup ? "" : "* { cursor: crosshair !important; user-select: none !important; }")
      site.head.append(style)
      let highlighted
      function mark(element) {
        highlighted?.removeAttribute("data-live-pin")
        highlighted = element
        element?.setAttribute("data-live-pin", "")
      }
      function hover(event) {
        mark(event.target.closest?.(selectable))
      }
      function choose(event) {
        const element = event.target.closest?.(selectable)
        event.preventDefault()
        event.stopPropagation()
        const target = available.get(element)
        if (target) callback.current(target)
      }
      function block(event) {
        event.preventDefault()
        if (event.target.closest?.(":disabled")) choose(event)
      }
      if (lookup) {
        const element = lookup.template === template && site.querySelectorAll(TARGETS[lookup.kind][0])[lookup.index]
        setMissing(!element)
        if (element) {
          mark(element)
          element.scrollIntoView({ block: "center", inline: "center" })
        }
      } else {
        setMissing(false)
        setChoices([...available.values()])
        site.addEventListener("pointerover", hover)
        site.addEventListener("pointerdown", block, true)
        site.addEventListener("click", choose, true)
      }
      site.addEventListener("keydown", escape)
      cleanup = () => {
        mark(null)
        style.remove()
        site.removeEventListener("pointerover", hover)
        site.removeEventListener("pointerdown", block, true)
        site.removeEventListener("click", choose, true)
        site.removeEventListener("keydown", escape)
      }
    }
    if (!lookup) iframe.scrollIntoView({ block: "start", inline: "nearest" })
    load()
    iframe.addEventListener("load", load)
    document.addEventListener("keydown", escape)
    return () => {
      cleanup?.()
      iframe.removeEventListener("load", load)
      document.removeEventListener("keydown", escape)
    }
  }, [frame, template, lookup])

  return <div className="chat-pin-tool" role="region" aria-label="Preview comment">
    <MapPin size={18} aria-hidden="true" />
    {missing ? <span role="status">This element is unavailable in the current design.</span>
      : lookup ? <span role="status">{targetLabel(lookup)}</span>
      : <div>
        <label htmlFor="chat-element">Click an element or choose below</label>
        <NativeSelect autoFocus id="chat-element" value="" onChange={event => onFinish(choices[Number(event.target.value)])}>
          <option disabled value="">Choose an element</option>
          {choices.map((target, index) => <option value={index} key={index}>{targetLabel(target)}</option>)}
        </NativeSelect>
      </div>}
    <Button type="button" size="compact" variant="outline" onClick={() => onFinish()}>{lookup ? "Back to chat" : "Cancel"}</Button>
  </div>
}

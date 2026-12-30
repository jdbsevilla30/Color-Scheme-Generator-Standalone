import { useLayoutEffect, useRef, useState } from "react"
import { RadioGroup } from "radix-ui"
import { ArrowDown, CircleDot, Copy, Eye, EyeOff, Grip, MoveDiagonal, Plus, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { GRADIENT_TARGETS, GRADIENT_TYPES, MAX_STOPS, addStop, gradientBackground, placedGradient, removeStop, setPlacement, stopColor } from "@/lib/gradients"
import { normalizeHex } from "@/lib/palette"
import { buttonTextColor } from "@/lib/preview"

const TYPE_ICONS = { linear: MoveDiagonal, radial: CircleDot, mesh: Grip }
const clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, Math.round(n)))

function Amount({ label, value, min = 0, max = 100, onChange, slider = true }) {
  const [draft, setDraft] = useState(null)
  const sliding = useRef(false)
  const unit = max === 360 ? "°" : "%"

  function finishSlide(event) {
    if (!sliding.current) return
    sliding.current = false
    onChange(event.currentTarget.valueAsNumber)
  }

  return (
    <div className="gradient-amount">
      <span className="field-label">{label}</span>
      {slider && <input aria-label={label} type="range" min={min} max={max} value={value} aria-valuetext={value + unit}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return
          sliding.current = true
          event.currentTarget.setPointerCapture(event.pointerId)
        }} onPointerUp={finishSlide} onLostPointerCapture={finishSlide}
        onChange={event => onChange(event.target.valueAsNumber, sliding.current)} />}
      <div className="amount-input">
        <Input type="number" inputMode="numeric" aria-label={slider ? label + " value" : label}
          min={min} max={max} value={draft ?? value} onChange={event => {
            const { value, valueAsNumber, validity } = event.target
            setDraft(value)
            if (validity.valid && value !== "") onChange(valueAsNumber)
          }} onBlur={() => {
            if (draft && Number.isFinite(Number(draft)) && Number(draft) !== value) onChange(clamp(Number(draft), min, max))
            setDraft(null)
          }} onKeyDown={event => {
            if (event.key === "Enter") event.currentTarget.blur()
          }} />
        <span aria-hidden="true">{unit}</span>
      </div>
    </div>
  )
}

// A quick touch drag can start a browser fling that swallows the next tap.
// Only the handles own these moves. The rest of the canvas can still scroll.
function captureTouchMoves(element) {
  const preventFling = event => { if (event.cancelable) event.preventDefault() }
  element.addEventListener("touchmove", preventFling, { passive: false })
  return () => element.removeEventListener("touchmove", preventFling)
}

function Handle({ label, x, y = undefined, color, number, active, onMove }) {
  const drag = useRef(null)
  const point = y !== undefined
  const position = point ? `${x}% horizontal, ${y}% vertical` : `${x}%`

  function start(event) {
    if (event.button !== 0 || !event.isPrimary) return
    const handle = event.currentTarget
    const { width, height } = handle.parentElement.getBoundingClientRect()
    drag.current = { pointerId: event.pointerId, x, y, lastX: x, lastY: y, left: event.clientX, top: event.clientY, width, height }
    handle.setPointerCapture(event.pointerId)
    onMove(x, y, true)
  }

  function move(event, done = false) {
    const start = drag.current
    if (start?.pointerId !== event.pointerId) return
    const nextX = clamp(start.x + (event.clientX - start.left) * 100 / start.width)
    const nextY = point ? clamp(start.y + (event.clientY - start.top) * 100 / start.height) : undefined
    if (!done && start.lastX === nextX && start.lastY === nextY) return
    start.lastX = nextX
    start.lastY = nextY
    if (done) drag.current = null
    onMove(nextX, nextY, !done)
  }

  function endDrag() {
    if (!drag.current) return
    const { lastX, lastY } = drag.current
    drag.current = null
    onMove(lastX, lastY)
  }

  function keydown(event) {
    const step = event.shiftKey ? 10 : 1
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: point ? [0, -step] : [step, 0], ArrowDown: point ? [0, step] : [-step, 0] }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      onMove(event.key === "Home" ? 0 : 100, y)
    } else if (Object.hasOwn(delta, event.key)) {
      event.preventDefault()
      const [dx, dy] = delta[event.key]
      onMove(clamp(x + dx), point ? clamp(y + dy) : undefined)
    }
  }

  return (
    <button ref={captureTouchMoves} type="button" className="gradient-handle" data-active={active} style={{ left: x + "%", top: (y ?? 50) + "%" }}
      {...(point ? { "aria-label": `${label}, ${position}` } : {
        role: "slider", "aria-label": label, "aria-valuenow": x, "aria-valuetext": position,
      })}
      onPointerDown={start} onPointerMove={move} onPointerUp={event => move(event, true)} onLostPointerCapture={endDrag}
      onKeyDown={keydown} onClick={event => {
        // Pointer down already selected this handle. A subsequent click can
        // otherwise overwrite the final movement before React commits it.
        if (event.detail === 0) onMove(x, y)
      }}>
      <span style={color ? { background: color, color: buttonTextColor(color) } : undefined}>{number ?? <CircleDot aria-hidden="true" />}</span>
    </button>
  )
}

function StopColor({ colors, stop, onChange }) {
  const color = stopColor(stop, colors)
  const [draft, setDraft] = useState(null)
  const [invalid, setInvalid] = useState(false)

  function choose(source) {
    setDraft(null)
    setInvalid(false)
    onChange(source)
  }

  function commit() {
    if (draft === null) return
    const hex = normalizeHex(draft)
    if (!hex) {
      setInvalid(true)
      return
    }
    setDraft(null)
    if (hex !== color) choose(hex)
  }

  return (
    <div className="stop-source">
      <div className="field">
        <label htmlFor="stop-source">Color source</label>
        <NativeSelect id="stop-source" value={typeof stop.source === "number" ? stop.source : "custom"}
          onChange={event => choose(event.target.value === "custom" ? color : Number(event.target.value))}>
          {colors.map((hex, index) => <option key={index} value={index}>{index + 1} · {hex}</option>)}
          <option value="custom">Custom color</option>
        </NativeSelect>
      </div>
      <div className="field">
        <label htmlFor="stop-hex">Stop hex</label>
        <div className="seed-control">
          <Input type="color" aria-label="Pick a stop color" value={color.toLowerCase()} onChange={event => choose(event.target.value.toUpperCase())} />
          <Input id="stop-hex" value={draft ?? color} autoComplete="off" spellCheck="false" aria-invalid={invalid}
            aria-describedby={invalid ? "stop-error" : undefined} onChange={event => {
              const text = event.target.value
              setDraft(text)
              setInvalid(false)
              const hex = normalizeHex(text)
              if (hex && text.trim().replace(/^#/, "").length === 6 && hex !== color) onChange(hex)
            }} onBlur={commit} onKeyDown={event => {
              if (event.key === "Enter") commit()
              if (event.key === "Escape") { setDraft(null); setInvalid(false) }
            }} />
        </div>
      </div>
      {invalid && <p id="stop-error" className="field-error" role="alert">Enter 3 or 6 hex digits. The preview still uses {color}.</p>}
    </div>
  )
}

export function GradientEditor({ colors, gradient: savedGradient, template, liveGradientRef, onChange, onReset, copy }) {
  // Keep continuous edits local. A pointer release commits one complete
  // gradient without rewriting the session or rerendering 100 swatches per frame.
  const [drag, setDrag] = useState(null)
  const gradient = drag?.colors === colors ? drag.value : savedGradient
  const { type, angle, center, active, stops } = gradient
  const target = placedGradient(gradient)?.target
  const mesh = type === "mesh"
  const stop = stops[active]
  const [showHandles, setShowHandles] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  const stopList = useRef(null)
  const background = gradientBackground(gradient, colors)
  const css = `background: ${background};`

  // Restore the committed fill if the editor is closed during a drag.
  useLayoutEffect(() => () => liveGradientRef.current?.(), [liveGradientRef])

  function update(change, dragging = false) {
    const value = { ...gradient, ...change }
    if (dragging) {
      setDrag({ colors, value })
      liveGradientRef.current?.(value)
    } else {
      setDrag(null)
      onChange(value)
    }
  }

  function changeStop(change, index = active, dragging = false) {
    update({ active: index, stops: stops.map((item, i) => i === index ? { ...item, ...change } : item) }, dragging)
  }

  function changeCount(next) {
    onChange(next)
    requestAnimationFrame(() => stopList.current?.children[next.active]?.focus({ preventScroll: true }))
  }

  return (
    <>
      <div className="tool-bar gradient-toolbar">
        <RadioGroup.Root className="gradient-types" aria-label="Gradient type" value={type}
          onValueChange={type => { setShowHandles(true); update({ type }) }}>
          {Object.entries(GRADIENT_TYPES).map(([value, label]) => {
            const Icon = TYPE_ICONS[value]
            return <RadioGroup.Item key={value} value={value}><Icon aria-hidden="true" />{label}</RadioGroup.Item>
          })}
        </RadioGroup.Root>
        <div className="tool-actions">
          <Button type="button" variant="ghost" onClick={() => {
            setDrag(null)
            setShowHandles(true)
            setResetKey(key => key + 1)
            onReset()
          }}><RotateCcw /> Reset gradient</Button>
          <Button type="button" onClick={() => copy(css, "Gradient CSS", "tools")}><Copy /> Copy CSS</Button>
        </div>
      </div>
      <div className="gradient-layout" key={resetKey}>
        <div className="gradient-visual">
          <div className="gradient-stage">
            <div className="gradient-preview" role="img" aria-label={`${GRADIENT_TYPES[type]} gradient preview`} style={{ background }} />
            {showHandles && type === "radial" && (
              <Handle label="Radial center" {...center} onMove={(x, y, dragging) => update({ center: { x, y } }, dragging)} />
            )}
            {showHandles && mesh && stops.map((item, index) => (
              <Handle key={index} number={index + 1} label={`Mesh point ${index + 1}`} color={stopColor(item, colors)}
                x={item.x} y={item.y} active={active === index}
                onMove={(x, y, dragging) => changeStop({ x, y }, index, dragging)} />
            ))}
          </div>
          {!mesh && (
            <div className="gradient-track" style={{ background: gradientBackground({ ...gradient, type: "linear", angle: 90 }, colors) }}>
              {stops.map((item, index) => (
                <Handle key={index} number={index + 1} label={`Stop ${index + 1} position`} color={stopColor(item, colors)}
                  x={item.position} active={active === index}
                  onMove={(position, _, dragging) => changeStop({ position }, index, dragging)} />
              ))}
            </div>
          )}
          {type === "linear" ? (
            <Amount label="Angle" value={angle} max={360} onChange={(angle, dragging) => update({ angle }, dragging)} />
          ) : (
            <div className="gradient-coordinates">
              {mesh ? <p className="subtle">Drag a point or use the arrow keys.</p> : (
                <>
                  <Amount label="Center X" value={center.x} slider={false} onChange={x => update({ center: { ...center, x } })} />
                  <Amount label="Center Y" value={center.y} slider={false} onChange={y => update({ center: { ...center, y } })} />
                </>
              )}
              <Button type="button" variant="ghost" size="compact" onClick={() => setShowHandles(!showHandles)}>
                {showHandles ? <EyeOff /> : <Eye />} {showHandles ? "Hide handles" : "Show handles"}
              </Button>
            </div>
          )}
        </div>
        <div className="gradient-settings">
          <div className="tool-bar">
            <h3>Color stops</h3>
            <Button type="button" variant="outline" size="compact" disabled={stops.length === MAX_STOPS} onClick={() => changeCount(addStop(gradient, colors))}>
              <Plus /> Add stop
            </Button>
          </div>
          <div ref={stopList} role="group" aria-label="Color stops" className="stop-list">
            {stops.map((item, index) => {
              const hex = stopColor(item, colors)
              return (
                <button key={index} type="button" aria-pressed={active === index} aria-label={`Select stop ${index + 1}, ${hex}`}
                  style={{ background: hex, color: buttonTextColor(hex) }} onClick={() => update({ active: index })}>{index + 1}</button>
              )
            })}
          </div>
          <StopColor key={active + "-" + stops.length} stop={stop} colors={colors} onChange={source => changeStop({ source })} />
          {mesh ? (
            <>
              <div className="gradient-coordinates">
                <Amount label="Point X" value={stop.x} slider={false} onChange={x => changeStop({ x })} />
                <Amount label="Point Y" value={stop.y} slider={false} onChange={y => changeStop({ y })} />
              </div>
              <Amount label="Spread" value={stop.spread} min={10} max={150} onChange={(spread, dragging) => changeStop({ spread }, active, dragging)} />
            </>
          ) : (
            <Amount label="Position" value={stop.position} onChange={(position, dragging) => changeStop({ position }, active, dragging)} />
          )}
          <div className="tool-bar">
            <p className="subtle" aria-live="polite">{typeof stop.source === "number" ? `Linked to color ${stop.source + 1}` : "Custom color"}</p>
            <Button type="button" variant="ghost" size="compact" disabled={stops.length === 2} onClick={() => changeCount(removeStop(gradient))}>
              <Trash2 /> Remove stop
            </Button>
          </div>
        </div>
      </div>
      <div className="tool-bar gradient-placement">
        <div className="gradient-target">
          <label className="field-label" htmlFor="gradient-target">Apply gradient to</label>
          <NativeSelect id="gradient-target" value={target ?? "none"} onChange={event => {
            const value = event.target.value
            update(value === "none" ? setPlacement(gradient, false) : setPlacement(gradient, true, value))
          }}>
            <option value="none">None</option>
            {Object.entries(GRADIENT_TARGETS).map(([value, { label }]) => (
              <option key={value} value={value} disabled={value === "buttons" && template === "dashboard"}>{label}</option>
            ))}
          </NativeSelect>
        </div>
        {target && <a href="#preview-title">View website preview <ArrowDown aria-hidden="true" /></a>}
      </div>
      <details className="gradient-code">
        <summary>View CSS</summary>
        <pre><code>{css}</code></pre>
      </details>
    </>
  )
}

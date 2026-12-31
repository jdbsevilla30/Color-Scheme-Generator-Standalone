import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ThemeToggle } from "@/components/theme-toggle"
import { SiteViewport } from "@/components/site-viewport"
import { ARTIFACTS, applyChanges, permits, TERMINAL } from "./protocol"
import { api, connect, forgetParticipant, liveRequest, messages, participantKey } from "./client"
import { useLiveChat } from "./use-chat"
import { ChatDock } from "./chat"
import { LiveStatus } from "./status"

export function Viewer({ link }) {
  const [status, setStatus] = useState(link.invalid ? "unavailable" : api ? "Connecting" : "Disconnected")
  const [state, setState] = useState(null)
  const [policy, setPolicy] = useState(null)
  const [ownerOnline, setOwnerOnline] = useState(false)
  const [resyncing, setResyncing] = useState(false)
  const [password, setPassword] = useState("")
  const [feedback, setFeedback] = useState("")
  const [manual, setManual] = useState("")
  const connection = useRef(null)
  const chat = useLiveChat(connection)
  const chatInfo = chat.model.info
  const snapshot = useRef(null)
  const grant = useRef(null)
  const currentPolicy = useRef(null)
  const connectionStatus = useRef(status)
  const resyncTimer = useRef(null)
  const authorizing = useRef(null)
  const busy = useRef(false)
  const [working, setWorking] = useState(false)
  const path = "/" + link.id

  function clearPolicy() {
    currentPolicy.current = null
    setPolicy(null)
    setManual("")
  }

  function applyPolicy(event) {
    if (event.policyVersion < (currentPolicy.current?.policyVersion ?? 0)) return
    currentPolicy.current = { policyVersion: event.policyVersion, permissions: event.permissions }
    setPolicy(event.permissions)
    setManual("")
  }

  function updateStatus(next) {
    connectionStatus.current = next
    setStatus(next)
    if (next !== "Connected") {
      chat.clear()
      clearResync()
      grant.current = null
      clearPolicy()
      setFeedback("")
    }
    if (TERMINAL[next] || next === "auth_required") {
      if (["ended", "revoked", "expired"].includes(next)) forgetParticipant(link.id)
      snapshot.current = null
      setState(null)
      setPassword("")
    }
  }

  function clearResync() {
    clearTimeout(resyncTimer.current)
    resyncTimer.current = null
    setResyncing(false)
  }

  function start(value = "") {
    authorizing.current?.abort()
    connection.current?.stop()
    updateStatus(snapshot.current ? "Reconnecting" : "Connecting")
    const lifecycle = new AbortController()
    authorizing.current = lifecycle
    connection.current = connect({
      id: link.id,
      async authorize() {
        const key = await participantKey(link.id)
        const { grant: capability } = await liveRequest(path + "/join", { viewer: link.viewer, password: value, participantKey: key }, {
          signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(10000)]),
        })
        if (!lifecycle.signal.aborted) grant.current = capability
        return capability
      },
      onStatus: updateStatus,
      onEvent(event) {
        chat.receive(event)
        if (event.type === "snapshot") {
          snapshot.current = { state: event.state, version: event.designVersion }
          clearResync()
          setState(event.state)
          setOwnerOnline(event.ownerOnline)
          applyPolicy(event)
        }
        if (event.type === "presence") setOwnerOnline(event.ownerOnline)
        if (event.type === "policy" && !resyncTimer.current) applyPolicy(event)
        if (event.type !== "delta" || !snapshot.current || resyncTimer.current || event.designVersion <= snapshot.current.version) return
        if (event.baseVersion !== snapshot.current.version || event.designVersion !== event.baseVersion + 1) {
          setResyncing(true)
          clearPolicy()
          resyncTimer.current = setTimeout(() => start(value), 2000)
          connection.current?.send("resync")
          return
        }
        const next = applyChanges(snapshot.current.state, event.changes)
        snapshot.current = { state: next, version: event.designVersion }
        setState(next)
      },
    })
  }

  useEffect(() => {
    document.title = "Live preview · Color Scheme Generator"
    if (!link.invalid && api) start()
    return () => {
      clearTimeout(resyncTimer.current)
      authorizing.current?.abort()
      connection.current?.stop()
    }
  }, [])

  async function getArtifact(format, copy) {
    const capability = grant.current
    if (busy.current || !capability || !permits(currentPolicy.current?.permissions ?? {}, format, copy)) return
    busy.current = true
    setWorking(true)
    setFeedback("")
    setManual("")
    function stillAllowed() {
      return capability === grant.current && connectionStatus.current === "Connected" &&
        permits(currentPolicy.current?.permissions ?? {}, format, copy)
    }
    try {
      const result = await liveRequest(path + "/artifact", { format, copy }, { bearer: capability, raw: true })
      if (copy) {
        const value = await result.text()
        if (!stillAllowed()) return
        try {
          await navigator.clipboard.writeText(value)
          if (stillAllowed()) setFeedback("Copied.")
        } catch {
          if (stillAllowed()) {
            setManual(value)
            setFeedback("Clipboard unavailable. Select and copy the exported text below.")
          }
        }
      } else {
        const blob = await result.blob()
        if (!stillAllowed()) return
        const url = URL.createObjectURL(blob)
        const download = document.createElement("a")
        download.href = url
        download.download = format
        download.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setFeedback("Download started.")
      }
    } catch (error) {
      if (capability === grant.current && connectionStatus.current === "Connected") setFeedback(error.message)
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  return <TooltipProvider delayDuration={350}>
    <main className="live-viewer">
      <header className="live-viewer-header">
        <div>
          <h1>Live preview</h1>
          <LiveStatus status={status} />
          {chatInfo?.access === "none" && <p className="subtle" role="status">
            Guest {chatInfo.self.number} · {chatInfo.pending ? "Chat needs owner approval" : "Preview only"}
          </p>}
        </div>
        <ThemeToggle />
      </header>
      {status === "auth_required" && <form className="live-password" onSubmit={(event) => {
        event.preventDefault()
        setPassword("")
        start(password)
      }}>
        <div className="field">
          <label htmlFor="viewer-password">Session password</label>
          <Input id="viewer-password" type="password" autoComplete="current-password" maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
        </div>
        <Button type="submit">Join session</Button>
      </form>}
      {status === "removed" && <p className="subtle">The owner removed you from this preview. Ask them to restore access before reloading.</p>}
      {TERMINAL[status] && status !== "removed" && <p className="subtle">Ask the owner for a new live preview link.</p>}
      {!api && !TERMINAL[status] && <p className="subtle">{messages.service_unavailable}</p>}
      {api && ["Disconnected", "capacity", "throttled"].includes(status) && <div className="live-dialog">
        {messages[status] && <p className="subtle">{messages[status]}</p>}
        <Button type="button" variant="outline" onClick={() => start()}>Retry connection</Button>
      </div>}
      {state && <div>
        {(status !== "Connected" || resyncing) && <p className="subtle" role="status">Showing the last received preview.</p>}
        {status === "Connected" && !resyncing && !ownerOnline && <p className="subtle" role="status">Owner offline. Showing the last saved design.</p>}
        <SiteViewport design={state} deterrents={policy} chat={chat} />
      </div>}
      {policy && Object.entries(ARTIFACTS).some(([format]) => permits(policy, format)) && <section className="live-dialog" aria-label="Viewer exports">
        <div className="palette-actions">
          {Object.entries(ARTIFACTS).map(([format, [label]]) => permits(policy, format) && <div className="palette-actions" key={format}>
            <Button type="button" variant="outline" disabled={working} onClick={() => getArtifact(format, false)}>Download {label}</Button>
            {permits(policy, format, true) && <Button type="button" variant="outline" disabled={working} onClick={() => getArtifact(format, true)}>Copy {label}</Button>}
          </div>)}
        </div>
        {feedback && <p role="status">{feedback}</p>}
        {manual && <div className="field">
          <label htmlFor="live-export-copy">Export text</label>
          <textarea id="live-export-copy" readOnly rows={6} value={manual} onFocus={(event) => event.target.select()} />
        </div>}
      </section>}
    </main>
    {state && <ChatDock chat={chat} template={state.template} />}
  </TooltipProvider>
}

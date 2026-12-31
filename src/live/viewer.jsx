import { useEffect, useRef, useState } from "react"
import { ChevronDown, Download, LogOut, Maximize2, MonitorSmartphone, Scaling } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { VIEWPORTS } from "@/design/contract"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip"
import { ThemeToggle } from "@/components/theme-toggle"
import { useCopyFallback } from "@/components/use-copy-fallback"
import { SiteViewport } from "@/components/site-viewport"
import { ARTIFACTS, applyChanges, permits, TERMINAL } from "./protocol"
import { api, connect, forgetParticipant, liveRequest, messages, participantKey, saveViewer } from "./client"
import { PreviewIdentity } from "./chat-people"
import { JoinSession } from "./join-session"
import { useLiveChat } from "./use-chat"
import { ChatDock } from "./chat"
import { LiveStatus } from "./status"

export function Viewer({ link }) {
  const [status, setStatus] = useState(link.invalid ? "unavailable" : api ? "Connecting" : "Disconnected")
  const [state, setState] = useState(null)
  const [policy, setPolicy] = useState(null)
  const [ownerOnline, setOwnerOnline] = useState(false)
  const [resyncing, setResyncing] = useState(false)
  const [challenge, setChallenge] = useState(null)
  const [feedback, setFeedback] = useState("")
  const [manual, setManual] = useState("")
  const copyField = useCopyFallback(manual)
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
  const [matchEditor, setMatchEditor] = useState(false)
  const [expanded, setExpanded] = useState(false)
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

  function updateStatus(next, details = null) {
    connectionStatus.current = next
    setStatus(next)
    if (next !== "Connected") {
      setExpanded(false)
      chat.clear()
      clearResync()
      grant.current = null
      clearPolicy()
      setFeedback("")
    }
    const needsEntry = next === "name_required" || next === "auth_required"
    if (needsEntry) {
      setChallenge({
        name: next === "name_required" || details?.nameRequired,
        password: next === "auth_required" || details?.passwordRequired,
        nameError: details?.nameError, incorrect: details?.incorrect,
      })
    } else if (next !== "Connecting") setChallenge(null)
    if (TERMINAL[next] || needsEntry || next === "left") {
      if (["ended", "revoked", "expired"].includes(next)) forgetParticipant(link.id)
      snapshot.current = null
      setState(null)
    }
  }

  function clearResync() {
    clearTimeout(resyncTimer.current)
    resyncTimer.current = null
    setResyncing(false)
  }

  function stop() {
    clearTimeout(resyncTimer.current)
    authorizing.current?.abort()
    connection.current?.stop()
    connection.current = null
  }

  function leave() {
    stop()
    saveViewer(null)
    updateStatus("left")
  }

  function start({ name = "", password = "" } = {}) {
    stop()
    if (connectionStatus.current === "left") saveViewer(link)
    updateStatus(snapshot.current ? "Reconnecting" : "Connecting")
    const lifecycle = new AbortController()
    authorizing.current = lifecycle
    connection.current = connect({
      id: link.id,
      async authorize() {
        const key = await participantKey(link.id)
        const { grant: capability } = await liveRequest(path + "/join", { viewer: link.viewer, name: name || undefined, password, participantKey: key }, {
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
          resyncTimer.current = setTimeout(() => start({ password }), 2000)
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
    return stop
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
            setFeedback("Clipboard unavailable. Copy the selected export below.")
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

  const preset = state && VIEWPORTS[state.viewport]
  const sizeAction = matchEditor ? "Fit window" : "Match editor"
  const toolbarAction = expanded ? "Show preview toolbar" : "Hide preview toolbar"
  const hasExports = policy && Object.keys(ARTIFACTS).some(format => permits(policy, format))
  const stale = status !== "Connected" || resyncing
  const notice = stale ? "Showing the last received preview." : !ownerOnline ? "Host offline. Showing the last saved design." : ""

  return <TooltipProvider delayDuration={350}>
    <main className="live-viewer" data-viewing={Boolean(state)} data-expanded={expanded}>
      <header className="live-viewer-header">
        <div className="live-viewer-details">
          <h1>Live preview</h1>
          <LiveStatus status={status} />
        </div>
        {chatInfo?.access === "none" && <PreviewIdentity chat={chat} />}
        {state && <ChatDock chat={chat} template={state.template} />}
        <div className="live-viewer-tools">
          {preset && <Tooltip label={matchEditor ? sizeAction : "Match editor · " + preset.width + (preset.height ? " × " + preset.height : "") + " px"}>
            <Button type="button" variant="outline" aria-label={sizeAction} onClick={() => setMatchEditor(!matchEditor)}>
              {matchEditor ? <Scaling /> : <MonitorSmartphone />}<span>{sizeAction}</span>
            </Button>
          </Tooltip>}
          {hasExports && <Dialog>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" aria-label="Exports"><Download /><span>Exports</span></Button>
            </DialogTrigger>
            <DialogContent closeLabel="Close exports">
              <DialogTitle className="live-title">Viewer exports</DialogTitle>
              <DialogDescription className="subtle">Files and copy options enabled by the host.</DialogDescription>
              <section className="live-dialog live-exports" aria-label="Viewer exports">
                <div className="palette-actions">
                  {Object.entries(ARTIFACTS).map(([format, [label]]) => permits(policy, format) && <div className="palette-actions" key={format}>
                    <Button type="button" variant="outline" disabled={working} onClick={() => getArtifact(format, false)}>Download {label}</Button>
                    {permits(policy, format, true) && <Button type="button" variant="outline" disabled={working} onClick={() => getArtifact(format, true)}>Copy {label}</Button>}
                  </div>)}
                </div>
                {feedback && <p id="live-export-status" role="status">{feedback}</p>}
                {manual && <div className="field">
                  <label htmlFor="live-export-copy">Export text</label>
                  <textarea ref={copyField} id="live-export-copy" aria-describedby="live-export-status"
                    readOnly rows={6} value={manual} onFocus={(event) => event.target.select()} />
                </div>}
              </section>
            </DialogContent>
          </Dialog>}
          <ThemeToggle />
          {state && <Tooltip label="Leave session">
            <Button type="button" variant="outline" aria-label="Leave session" onClick={leave}>
              <LogOut /><span>Leave session</span>
            </Button>
          </Tooltip>}
        </div>
        {state && <Tooltip label={toolbarAction}>
          <Button type="button" variant="outline" size="icon" className="live-viewer-expand" aria-label={toolbarAction}
            onClick={() => {
              if (!expanded && chat.model.pane) chat.show(null)
              setExpanded(!expanded)
            }}>
            {expanded ? <ChevronDown /> : <Maximize2 />}
            {expanded && notice && <span role="status">{stale ? "Syncing…" : "Host offline"}</span>}
          </Button>
        </Tooltip>}
      </header>
      {challenge && <JoinSession challenge={challenge} pending={status === "Connecting"} onJoin={start} />}
      {status === "left" && <section className="live-entry">
        <div>
          <LogOut className="live-entry-icon" aria-hidden="true" />
          <h2>You left the session</h2>
          <p className="subtle">You can rejoin with the same link while this preview is active.</p>
        </div>
        <Button type="button" onClick={() => start()}>Rejoin session</Button>
      </section>}
      {status === "removed" && <p className="subtle">The host removed you from this preview. Ask them to restore access before reloading.</p>}
      {TERMINAL[status] && status !== "removed" && <p className="subtle">Ask the host for a new live preview link.</p>}
      {!api && !TERMINAL[status] && <p className="subtle">{messages.service_unavailable}</p>}
      {api && ["Disconnected", "capacity", "throttled"].includes(status) && <div className="live-dialog">
        {messages[status] && <p className="subtle">{messages[status]}</p>}
        <Button type="button" variant="outline" onClick={() => start()}>Retry connection</Button>
      </div>}
      {state && <div className="live-viewer-stage">
        {!expanded && notice && <p className="subtle" role="status">{notice}</p>}
        <SiteViewport design={state} deterrents={policy} chat={chat} matchEditor={matchEditor && !expanded} />
      </div>}
    </main>
  </TooltipProvider>
}

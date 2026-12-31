import { useLayoutEffect, useRef, useState } from "react"
import { Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCopyFallback } from "@/components/use-copy-fallback"
import { NativeSelect } from "@/components/ui/native-select"
import { designShareUrl } from "@/design/sharing"
import { FLAGS, HOUR, liveUrl } from "./protocol"
import { CHAT_MODES, displayName, participantLabel } from "./chat-protocol"
import { DisplayNameField } from "./display-name"
import { LiveStatus } from "./status"

export function ShareDialog({ design, owner }) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState("")
  const copyLive = useRef(null)
  const done = useRef(null)
  const endSession = useRef(null)
  const revokeLink = useRef(null)
  const copyAttempt = useRef(0)
  const [feedback, setFeedback] = useState("")
  const [manual, setManual] = useState(null)
  const copyField = useCopyFallback(manual)
  const [draft, setDraft] = useState({})
  const [hostName, setHostName] = useState("")
  const [chatMode, setChatMode] = useState("open")
  const [password, setPassword] = useState("")
  const [passwordAction, setPasswordAction] = useState("")
  const [duration, setDuration] = useState("")
  const active = owner.session?.active
  const wasActive = useRef(active)
  const href = active ? liveUrl(window.location.href, owner.session) : ""
  const flags = owner.info?.permissions ?? {}

  // Starting a session replaces the submit button. Wait for its replacement to mount.
  useLayoutEffect(() => {
    if (open && active && !wasActive.current) copyLive.current?.focus()
    wasActive.current = active
  }, [active, open])

  async function copyLink(value, label, live = false) {
    const attempt = ++copyAttempt.current
    setManual(null)
    try {
      await navigator.clipboard.writeText(value)
      if (attempt !== copyAttempt.current) return
      setFeedback(label + " copied.")
    } catch {
      if (attempt !== copyAttempt.current) return
      setManual({ value, live })
      setFeedback("Clipboard unavailable. Copy the selected link below.")
    }
  }

  function copyPreview() {
    setManual(null)
    try {
      return copyLink(designShareUrl(design, window.location.href), "Preview link")
    } catch (error) {
      setFeedback(error.message)
    }
  }

  function values() {
    return {
      ...(!active && { chatMode, hostName: displayName(hostName) }),
      ...draft,
      ...(duration && { durationMs: Number(duration) * HOUR }),
      ...(passwordAction === "set" && { password }),
      ...(passwordAction === "remove" && { password: "" }),
    }
  }

  function reset() {
    setDraft({})
    setHostName("")
    setChatMode("open")
    setDuration("")
    setPassword("")
    setPasswordAction("")
  }

  async function submit(event) {
    event.preventDefault()
    copyAttempt.current++
    setManual(null)
    setFeedback("")
    if (!active) {
      if (displayName(hostName) && await owner.start(values())) reset()
      return
    }
    if (await owner.manage("settings", values())) {
      reset()
      setFeedback("Live settings updated.")
    }
  }

  function cancelConfirmation() {
    const trigger = confirm === "end" ? endSession : revokeLink
    setConfirm("")
    requestAnimationFrame(() => trigger.current?.focus())
  }

  const canUpdate = Boolean(owner.info) && owner.status !== "replaced"
  return (
    <Dialog open={open} onOpenChange={(next) => {
      copyAttempt.current++
      setOpen(next)
      setConfirm("")
      setFeedback("")
      setManual(null)
      if (!next) reset()
    }}>
      <DialogTrigger asChild><Button type="button" variant="outline"><Share2 /> Share preview</Button></DialogTrigger>
      <DialogContent closeLabel="Close share settings" onEscapeKeyDown={event => {
        if (!confirm) return
        event.preventDefault()
        if (!owner.working) cancelConfirmation()
      }} onCloseAutoFocus={event => {
        // Starting a room opens chat behind this dialog, over the original trigger on phones.
        const chat = document.getElementById("live-chat-close")
        if (!chat) return
        event.preventDefault()
        chat.focus({ preventScroll: true })
      }}>
        <DialogTitle className="live-title">Share preview</DialogTitle>
        <DialogDescription className="subtle">Copy the current design or share updates as you edit.</DialogDescription>
        <div className="live-dialog">
          {(design.media?.logoUpload || design.media?.imageUpload) && <p className="subtle">Preview links and live sessions use preset artwork. Your uploaded images stay on this device.</p>}
          <Button type="button" variant="outline" onClick={copyPreview}>Copy preview link</Button>
          <label className="live-check"><input type="checkbox" checked={owner.enabled} disabled={!owner.available || active || owner.working} onChange={(event) => owner.setEnabled(event.target.checked)} /> Enable Live Preview</label>
          {!owner.available && <p className="subtle">Live sharing requires a configured live service.</p>}
          {owner.enabled && owner.available && <form onSubmit={submit} className="live-dialog">
            {!active && <DisplayNameField id="live-host-name" value={hostName} onChange={setHostName} />}
            {!active && <div className="field">
              <label htmlFor="live-chat-mode">Session chat</label>
              <NativeSelect id="live-chat-mode" value={chatMode} disabled={owner.working}
                onChange={event => setChatMode(event.target.value)}>
                {Object.entries(CHAT_MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
              <p className="subtle">{chatMode === "approval"
                ? "Guests can watch after entering their name. Give each guest chat access in People."
                : chatMode === "off" ? "Share the design without chat. You can turn chat on later."
                : "Anyone with access can read recent messages and join the conversation."}</p>
            </div>}
            {active && owner.chat.model.info && <div className="live-dialog">
              <p>Sharing as <bdi>{participantLabel(owner.chat.model.info.self)}</bdi></p>
              <p className="subtle">Session chat · {CHAT_MODES[owner.chat.model.info.mode]}</p>
              <Button type="button" size="compact" variant="outline" onClick={() => {
                reset()
                setOpen(false)
                owner.chat.show("people")
              }}>Manage participants</Button>
            </div>}
            <details>
              <summary>Advanced settings</summary>
              <fieldset className="live-dialog" disabled={owner.working || (active && !canUpdate)}>
                <legend className="sr-only">Live preview policies</legend>
                {Object.entries(FLAGS).map(([key, label]) => <label key={key} className="live-check">
                  <input type="checkbox" checked={draft[key] ?? flags[key] ?? false}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })} /> {label}
                </label>)}
                <p className="subtle">These settings control app-provided exports and copy. Viewers can still inspect the rendered page and take screenshots. Files and standard links already shared remain usable.</p>
                <div className="field">
                  <label htmlFor="live-password-action">Password {owner.info?.passwordRequired ? "(enabled)" : ""}</label>
                  <NativeSelect id="live-password-action" value={passwordAction} onChange={(event) => setPasswordAction(event.target.value)}>
                    <option value="">{active ? "Keep current setting" : "No password"}</option>
                    <option value="set">Set password</option>
                    {active && <option value="remove">Remove password</option>}
                  </NativeSelect>
                </div>
                {passwordAction === "set" && <div className="field">
                  <label htmlFor="live-owner-password">Session password</label>
                  <Input id="live-owner-password" type="password" autoComplete="new-password" required maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>}
                <div className="field">
                  <label htmlFor="live-duration">Expiration</label>
                  <NativeSelect id="live-duration" value={duration} onChange={(event) => setDuration(event.target.value)}>
                    <option value="">{active ? "Keep current expiration" : "1 hour"}</option>
                    <option value="0.25">15 minutes from now</option>
                    <option value="1">1 hour from now</option>
                    <option value="4">4 hours from now</option>
                    <option value="24">24 hours from now (lifetime limit applies)</option>
                  </NativeSelect>
                </div>
              </fieldset>
            </details>
            <div className="palette-actions">
              {!active && <Button type="submit" disabled={!design.palette || !displayName(hostName) || owner.working}>{owner.working ? "Starting…" : "Start session"}</Button>}
              {active && <Button type="submit" variant="outline" disabled={!canUpdate || owner.working}>Apply live settings</Button>}
              {active && <Button ref={copyLive} type="button" variant="outline" onClick={() => copyLink(href, "Live preview link", true)}>Copy live preview link</Button>}
            </div>
            <LiveStatus status={owner.status} />
            {active && owner.info && <p className="subtle">{owner.info.viewerCount} {owner.info.viewerCount === 1 ? "viewer" : "viewers"} · Expires <time dateTime={new Date(owner.info.expiresAt).toISOString()}>{new Date(owner.info.expiresAt).toLocaleString()}</time></p>}
            {active && ["Disconnected", "replaced", "auth_required"].includes(owner.status) && <Button type="button" variant="outline" onClick={owner.retry}>Retry connection</Button>}
            {active && !confirm && <div className="palette-actions">
              <Button ref={endSession} type="button" variant="outline" disabled={owner.working} onClick={() => setConfirm("end")}>End session</Button>
              <Button ref={revokeLink} type="button" variant="outline" disabled={owner.working} onClick={() => setConfirm("revoke")}>Revoke link</Button>
            </div>}
            {confirm && active && <div className="live-dialog">
              <p id="disconnect-prompt">{confirm === "end" ? "End this session and disconnect all viewers?" : "Revoke this link and disconnect all viewers?"}</p>
              <div className="palette-actions">
                <Button type="button" disabled={owner.working} onClick={async () => {
                  if (await owner.manage(confirm)) {
                    copyAttempt.current++
                    setFeedback(confirm === "end" ? "Session ended." : "Link revoked.")
                    setConfirm("")
                    setManual(null)
                    requestAnimationFrame(() => done.current?.focus())
                  }
                }}>{confirm === "end" ? "Confirm end session" : "Confirm revoke link"}</Button>
                <Button type="button" variant="outline" autoFocus aria-describedby="disconnect-prompt"
                  disabled={owner.working} onClick={cancelConfirmation}>Cancel</Button>
              </div>
            </div>}
            {owner.working && active && <p className="subtle" role="status">Saving…</p>}
          </form>}
          {owner.error && <p className="field-error" role="alert">{owner.error}</p>}
          {feedback && <p id="preview-link-status" role="status">{feedback}</p>}
          {manual && (!manual.live || href === manual.value) && <div className="field">
            <label htmlFor="manual-preview-link">Link to copy</label>
            <Input ref={copyField} id="manual-preview-link" aria-describedby="preview-link-status"
              readOnly value={manual.value} onFocus={(event) => event.target.select()} />
          </div>}
          <DialogClose asChild><Button ref={done} type="button" variant="ghost">Done</Button></DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

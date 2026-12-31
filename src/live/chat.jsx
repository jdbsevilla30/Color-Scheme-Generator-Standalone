import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowDown, MapPin, MessageCircle, MessageSquareText, Send, SmilePlus, Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChatPeople, ParticipantName } from "./chat-people"
import { ChatPin } from "./chat-pin"
import { participantLabel, REACTIONS, TEXT_LIMIT, targetLabel } from "./chat-protocol"
import { secret } from "./protocol"
import "./chat.css"

function Message({ message, chat, onLocate }) {
  const [reactions, setReactions] = useState(false)
  const { self, access } = chat.model.info
  const { name, target, time } = message
  const mine = self.id === message.author
  const date = new Date(time)
  const timestamp = <time dateTime={date.toISOString()}>{date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
  if (message.kind === "rename") return <li className="chat-event">
    <p>{message.text}</p>{timestamp}
  </li>
  const values = Object.values(message.reactions)
  return <li className="chat-message" data-mine={mine}>
    <div className="chat-byline">
      <ParticipantName person={{ name, id: message.author }} />
      {mine && <small>(you)</small>}
      {timestamp}
      {access === "write" && <button type="button" className="chat-react" aria-label={"React to message " + message.id}
        title="Add a reaction" aria-expanded={reactions} onClick={() => setReactions(!reactions)}><SmilePlus size={16} /></button>}
    </div>
    {target && <button type="button" className="chat-target" onClick={() => onLocate(target)}>
      <MapPin size={13} aria-hidden="true" />{targetLabel(target)}
    </button>}
    <p dir="auto">{message.text}</p>
    {(values.length > 0 || reactions) && <div className="chat-reactions">
      {Object.entries(REACTIONS).map(([emoji, label]) => {
        const count = values.filter(value => value === emoji).length
        if (!count && (!reactions || access !== "write")) return null
        return <button type="button" key={emoji} disabled={access !== "write"} aria-pressed={message.reactions[self.id] === emoji}
          aria-label={label + (count ? " (" + count + ")" : "")} title={label} onClick={() => {
            chat.send("chat_react", { messageId: message.id, emoji })
            setReactions(false)
          }}>{emoji}{count > 0 && <span>{count}</span>}</button>
      })}
    </div>}
  </li>
}

function Messages({ chat, onLocate }) {
  const { messages, info } = chat.model
  const log = useRef(null)
  const [away, setAway] = useState(false)
  const last = messages.at(-1)
  function latest() {
    log.current.scrollTop = log.current.scrollHeight
    setAway(false)
  }
  useLayoutEffect(() => {
    if (!away || last?.author === info.self.id) latest()
  }, [last?.id])

  return <div className="chat-history">
    <div className="chat-scroll" ref={log} role="log" aria-label="Live messages" aria-relevant="additions"
      tabIndex={0} onScroll={({ currentTarget }) => setAway(currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight > 40)}>
      {messages.length ? <ol>
        {messages.map(message => <Message key={message.id} message={message} chat={chat} onLocate={onLocate} />)}
      </ol> : <div className="chat-empty">
        <MessageSquareText aria-hidden="true" />
        <strong>No messages yet</strong>
        <p>{info.access === "write" ? "Start a conversation or pin a comment to the design." : "Messages will appear here."}</p>
      </div>}
    </div>
    {away && <Button type="button" className="chat-latest" size="compact" onClick={latest}><ArrowDown />Latest</Button>}
  </div>
}

function Discussion({ chat, template }) {
  const { pane, info, messages, typing, unread, error, failed } = chat.model
  const { access, self, people, mode } = info
  const [draft, setDraft] = useState("")
  const [target, setTarget] = useState(null)
  const [pin, setPin] = useState(null)
  const [pending, setPending] = useState("")
  const lastTyping = useRef(0)
  const trigger = useRef(null)
  const closeButton = useRef(null)
  const composer = useRef(null)
  const write = access === "write"
  const online = people.filter(person => person.online)
  const waiting = mode === "approval" && online.some(person => person.access === "default")
  const writers = online.filter(person => typing[person.id]).map(participantLabel)
  const unreadBadge = unread > 0 && <span className="chat-unread" aria-label={unread + (unread === 1 ? " unread message" : " unread messages")}>{unread}</span>

  useLayoutEffect(() => {
    if (!write) {
      setDraft("")
      setTarget(null)
      setPending("")
      if (pin && !pin.target) setPin(null)
    }
  }, [write])
  useEffect(() => {
    if (!pending) return
    if (messages.some(message => message.requestId === pending && message.author === self.id)) {
      setDraft("")
      setTarget(null)
      setPending("")
      composer.current?.focus({ preventScroll: true })
    } else if (failed === "chat_post") setPending("")
  }, [messages, pending, failed, self.id])

  useLayoutEffect(() => {
    if (pane && !pin && document.activeElement === document.body) closeButton.current?.focus({ preventScroll: true })
  }, [Boolean(pane), Boolean(pin)])

  function close() {
    chat.show(null)
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  function post() {
    if (!draft.trim() || !write || pending) return
    const requestId = secret()
    if (chat.send("chat_post", { requestId, text: draft, ...(target && { target }) })) setPending(requestId)
  }

  if (pin) return <ChatPin frame={chat.frame} template={template} pin={pin} onFinish={choice => {
    if (choice) setTarget(choice)
    setPin(null)
    requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }))
  }} />
  if (!pane) return <Button type="button" className="chat-launch" ref={trigger}
    title={mode === "off" ? "Manage participants" : "Live chat"}
    aria-label={mode === "off" ? "Manage participants" : "Live chat"} aria-expanded={false}
    onClick={() => chat.show(mode === "off" ? "people" : "chat")}>
    {mode === "off" ? <Users /> : <MessageCircle />}
    <span className="chat-launch-label">{mode === "off" ? "Manage participants" : "Live chat"}</span>
    {unreadBadge || (waiting && <span className="chat-dot" aria-label="Guest awaiting approval" />)}
  </Button>

  return <aside className="chat-panel" aria-label="Live chat" onKeyDown={event => {
    if (event.key === "Escape") {
      event.preventDefault()
      close()
    }
  }}>
    <div className="chat-header">
      <div><h2>Live chat</h2><span><i className="chat-presence" data-online="true" />{online.length} online</span></div>
      <Button id="live-chat-close" ref={closeButton} type="button" size="icon" variant="ghost" aria-label="Close live chat" onClick={close}><X /></Button>
    </div>
    <div className="chat-nav">
      <button type="button" aria-pressed={pane === "chat"} disabled={mode === "off"} onClick={() => chat.show("chat")}>
        <MessageCircle size={15} /> Messages {unreadBadge}
      </button>
      <button type="button" aria-pressed={pane === "people"} onClick={() => chat.show("people")}>
        <Users size={15} /> People {waiting && <span className="chat-dot" aria-label="Guest awaiting approval" />}
      </button>
    </div>
    {pane === "people" ? <ChatPeople chat={chat} /> : <>
      <Messages chat={chat} onLocate={choice => setPin({ target: choice })} />
      <div className="chat-typing" role="status">
        {writers.length ? (writers.length === 1 ? writers[0] + " is typing…" : "Several people are typing…")
          : write ? "Posting as " + participantLabel(self) : "Read only · You can follow this conversation."}
      </div>
      {write && <form className="chat-form" onSubmit={event => { event.preventDefault(); post() }}>
        {target && <button type="button" className="chat-target" aria-label="Remove comment pin" onClick={() => setTarget(null)}>
          <MapPin size={13} /> {targetLabel(target)} <X size={13} />
        </button>}
        <textarea aria-label="Chat message" rows={2} placeholder="Write a message…" maxLength={TEXT_LIMIT}
          value={draft} readOnly={Boolean(pending)} onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              post()
            }
          }} onChange={event => {
            setDraft(event.target.value)
            if (event.target.value.trim() && Date.now() - lastTyping.current > 1400) {
              chat.send("chat_typing")
              lastTyping.current = Date.now()
            }
          }} ref={composer} />
        <div className="chat-actions">
          <Button variant="ghost" type="button" size="compact" disabled={Boolean(pending)} onClick={() => setPin({})}>
            <MapPin /> Pin to preview
          </Button>
          {draft.length >= TEXT_LIMIT - 50 && <small>{TEXT_LIMIT - draft.length} left</small>}
          <Button type="submit" size="compact" disabled={Boolean(pending) || !draft.trim()} aria-label="Send message"><Send /> Send</Button>
        </div>
      </form>}
      <p className="chat-retention">Recent messages are cleared when this session ends.</p>
    </>}
    {error && <div className="chat-alert" role="alert"><p>{error}</p>
      <Button variant="ghost" size="icon" aria-label="Dismiss chat error" onClick={chat.dismiss}><X /></Button>
    </div>}
  </aside>
}

export function ChatDock({ chat, template }) {
  const { info } = chat.model
  if (!info?.people) return null
  return <Discussion chat={chat} template={template} />
}

import { useState } from "react"
import { ShieldCheck, UserMinus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { CHAT_ACCESS, CHAT_MODES, NAME_LIMIT } from "./chat-protocol"

export function GuestName({ person }) {
  const custom = person.number && person.name !== "Guest " + person.number
  return <span className="chat-name"><bdi>{person.name}</bdi>{custom && <small> #{person.number}</small>}</span>
}

function Rename({ chat, self }) {
  const [name, setName] = useState("")
  return <form className="chat-rename" onSubmit={event => {
    event.preventDefault()
    if (name.trim()) chat.send("chat_name", { name })
  }}>
    <label htmlFor="chat-name">Your display name</label>
    <div>
      <Input id="chat-name" value={name} placeholder={self.name} maxLength={NAME_LIMIT} autoComplete="off"
        onChange={event => setName(event.target.value)} />
      <Button size="compact" variant="outline" type="submit" disabled={!name.trim() || name.trim() === self.name}>Save name</Button>
    </div>
  </form>
}

function Participant({ person, chat }) {
  const [removing, setRemoving] = useState(false)
  const { mode, self } = chat.model.info
  const selfRow = person.id === self.id
  const canManage = self.id === "owner" && !selfRow
  const removed = person.access === "removed"
  const pending = mode === "approval" && person.access === "default"
  function change(access) {
    setRemoving(false)
    chat.send("chat_access", { id: person.id, access })
  }

  return <li className="chat-person" aria-label={person.name}>
    <div className="chat-person-title">
      <i className="chat-presence" data-online={person.online} aria-hidden="true" />
      <GuestName person={person} />
      {selfRow && <small>(you)</small>}
      <small className="chat-online">{removed ? "Removed" : person.online ? "Online" : "Offline"}</small>
    </div>
    {canManage && (removed
      ? <Button type="button" size="compact" variant="outline" onClick={() => change("none")}>Restore preview only</Button>
      : removing ? <div className="chat-confirm">
        <p>Remove <GuestName person={person} /> from the preview on this browser?</p>
        <Button type="button" size="compact" onClick={() => change("removed")}>Confirm removal</Button>
        <Button type="button" size="compact" variant="ghost" onClick={() => setRemoving(false)}>Cancel</Button>
      </div> : <div className="chat-access">
        <NativeSelect aria-label={"Chat access for " + person.name} value={person.access}
          onChange={event => change(event.target.value)}>
          <option value="default">{pending ? "Needs approval" : mode === "off" ? "Room default" : "Can chat (default)"}</option>
          {Object.entries(CHAT_ACCESS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
        <Button type="button" variant="ghost" size="icon" aria-label={"Remove " + person.name + " from preview"}
          title="Remove from preview" onClick={() => setRemoving(true)}><UserMinus /></Button>
      </div>)}
  </li>
}

export function ChatPeople({ chat }) {
  const { info } = chat.model
  const { self, mode, people } = info
  const owner = self.id === "owner"
  return <div className="chat-people">
    {owner ? <div className="chat-privacy">
      <label htmlFor="room-chat"><ShieldCheck size={16} aria-hidden="true" /> Session chat</label>
      <NativeSelect id="room-chat" value={mode} onChange={event => chat.send("chat_mode", { mode: event.target.value })}>
        {Object.entries(CHAT_MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </NativeSelect>
      <p>{mode === "approval" ? "Match the guest number on their preview, then choose Can chat or Read only."
        : mode === "off" ? "Chat is paused for everyone. Individual settings are saved."
        : "Read only lets guests follow along. No chat hides the conversation and keeps the preview open."}</p>
      <p>Guest numbers identify a browser. Use approval to limit access from new browsers.</p>
    </div> : info.access === "write" && <Rename key={self.name} chat={chat} self={self} />}
    <ul aria-label="Participants">
      {people.map(person => <Participant key={person.id} person={person} chat={chat} />)}
    </ul>
    {owner && people.length === 1 && <p className="chat-note">Share your live preview link to invite guests.</p>}
  </div>
}

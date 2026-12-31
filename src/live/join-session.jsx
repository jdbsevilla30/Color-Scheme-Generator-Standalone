import { useState } from "react"
import { Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { displayName, NAME_ERRORS } from "./chat-protocol"
import { DisplayNameField } from "./display-name"

export function JoinSession({ challenge, pending, onJoin }) {
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [submittedName, setSubmittedName] = useState("")
  const ready = (!challenge.name || displayName(name)) && (!challenge.password || password)

  return <form className="live-entry" onSubmit={event => {
    event.preventDefault()
    if (!ready || pending) return
    setSubmittedName(name)
    setPassword("")
    onJoin({ name: displayName(name), password })
  }}>
    <div>
      <Users className="live-entry-icon" aria-hidden="true" />
      <h2>Join live preview</h2>
      <p className="subtle">{challenge.name
        ? "The host and other participants will see your name."
        : "Enter the session password to continue."}</p>
    </div>
    {challenge.name && <DisplayNameField id="viewer-name" value={name} onChange={setName}
      error={submittedName === name && !pending ? NAME_ERRORS[challenge.nameError] : ""} />}
    {challenge.password && <div className="field">
      <label htmlFor="viewer-password">Session password</label>
      <Input id="viewer-password" type="password" autoComplete="current-password" maxLength={128} required
        value={password} onChange={event => setPassword(event.target.value)} />
      {challenge.incorrect && !pending && <p className="field-error" role="alert">Incorrect password. Try again.</p>}
    </div>}
    <Button type="submit" disabled={!ready || pending}>{pending ? "Joining…" : "Join session"}</Button>
  </form>
}

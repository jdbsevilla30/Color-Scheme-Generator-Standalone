import { Input } from "@/components/ui/input"
import { displayName, NAME_ERRORS, NAME_LIMIT } from "./chat-protocol"

export function DisplayNameField({ id, value, onChange, error = "" }) {
  const problem = value.trim() && !displayName(value) ? NAME_ERRORS.name : error
  return <div className="field">
    <label htmlFor={id}>Your display name</label>
    <Input id={id} value={value} required maxLength={NAME_LIMIT} autoComplete="nickname"
      aria-invalid={Boolean(problem)} aria-describedby={problem ? id + "-error" : undefined}
      onChange={event => onChange(event.target.value)} />
    {problem && <p id={id + "-error"} className="field-error" role="alert">{problem}</p>}
  </div>
}

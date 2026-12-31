import { TERMINAL } from "./protocol"

const labels = { ...TERMINAL, auth_required: "Password required", name_required: "Name required", left: "Disconnected", capacity: "Room full", throttled: "Try again later", replaced: "Connection replaced" }

export function LiveStatus({ status }) {
  return <span className="live-status" data-connected={status === "Connected"} role="status">{labels[status] ?? status}</span>
}

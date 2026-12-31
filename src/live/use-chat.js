import { useEffect, useReducer, useRef } from "react"
import { NAME_ERRORS } from "./chat-protocol.js"

const initial = { info: null, pane: null, messages: [], typing: {}, unread: 0, error: "" }
const errors = {
  forbidden: "You no longer have permission to do that.",
  invalid: "Check your message or try again with a recent comment.",
  ...NAME_ERRORS,
  throttled: "Please wait a few seconds before sending more.",
  stale_target: "The template changed. Choose a new element or remove the pin.",
  disconnected: "Chat is reconnecting. Try again after it connects.",
}

function update(state, event) {
  switch (event.type) {
    case "reset": return initial
    case "show":
      return { ...state, pane: event.pane, unread: event.pane === "chat" ? 0 : state.unread, error: "", failed: null }
    case "chat_info": {
      if (event.access === "none") {
        const pane = event.self.id === "owner" && state.pane ? "people" : null
        return { ...initial, info: event, pane }
      }
      const typing = Object.fromEntries(Object.entries(state.typing).filter(([id]) =>
        event.people.some(person => person.id === id && person.online)))
      // Open once when chat becomes available. Presence and profile updates
      // should leave a dismissed panel closed and keep People open for moderation.
      const opened = !state.info || state.info.access === "none" || event.mode !== state.info.mode
      const pane = state.pane ?? (opened ? "chat" : null)
      return { ...state, info: event, typing, pane, unread: pane === "chat" ? 0 : state.unread }
    }
    case "chat_history":
      return { ...state, messages: event.messages, unread: Math.min(state.unread, event.messages.length), typing: {} }
    case "chat_message": {
      const message = event.message
      if (state.messages.some(item => item.id === message.id)) return state
      const mine = message.author === state.info?.self.id
      const unread = state.unread + Number(!mine && state.pane !== "chat")
      const typing = { ...state.typing }
      delete typing[message.author]
      const messages = [...state.messages.filter(item => item.id >= (event.oldest ?? 0)), message]
      return { ...state, typing, messages, unread: Math.min(unread, messages.length), error: mine ? "" : state.error }
    }
    case "chat_reactions": {
      const messages = state.messages.filter(item => item.id >= event.oldest)
        .map(item => item.id === event.message.id ? event.message : item)
      return { ...state, messages, unread: Math.min(state.unread, messages.length) }
    }
    case "chat_typing":
      return { ...state, typing: { ...state.typing, [event.id]: event.until } }
    case "expire":
      return { ...state, typing: Object.fromEntries(Object.entries(state.typing).filter(([, until]) => until > event.now)) }
    case "chat_error":
      return { ...state, error: errors[event.code] ?? errors.invalid, failed: event.action }
    case "dismiss": return { ...state, error: "", failed: null }
    default: return state
  }
}

export function useLiveChat(connection) {
  const frame = useRef(null)
  const [model, dispatch] = useReducer(update, initial)
  const expiry = Math.min(...Object.values(model.typing))
  useEffect(() => {
    if (!Number.isFinite(expiry)) return
    const timer = setTimeout(() => dispatch({ type: "expire", now: Date.now() }), Math.max(0, expiry - Date.now()))
    return () => clearTimeout(timer)
  }, [expiry])

  function receive(event) {
    if (event.type.startsWith("chat_")) dispatch(event.type === "chat_typing" ? { ...event, until: Date.now() + 3500 } : event)
  }

  function send(type, payload = {}) {
    if (model.error) dispatch({ type: "dismiss" })
    if (connection.current?.send(type, payload)) return true
    dispatch({ type: "chat_error", code: "disconnected", action: type })
    return false
  }

  return {
    frame, model, receive, send,
    clear: () => dispatch({ type: "reset" }),
    show: pane => dispatch({ type: "show", pane }),
    dismiss: () => dispatch({ type: "dismiss" }),
  }
}

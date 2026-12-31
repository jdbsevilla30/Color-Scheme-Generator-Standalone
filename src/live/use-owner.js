import { useEffect, useRef, useState } from "react"
import { sharedDesign } from "../design/contract.js"
import { api, connect, liveRequest, messages, readOwner, saveOwner } from "./client.js"
import { changesBetween, secret, TERMINAL } from "./protocol.js"
import { useLiveChat } from "./use-chat.js"

export function useLiveOwner(design, restoreDesign, scope = "") {
  const [session, setSession] = useState(() => readOwner(scope))
  const [enabled, setEnabled] = useState(Boolean(session))
  const [status, setStatus] = useState(session?.active ? "Reconnecting" : "Ready")
  const [info, setInfo] = useState(null)
  const [error, setError] = useState("")
  const [working, setWorking] = useState(false)
  const latest = useRef(design)
  const controller = useRef(null)
  const chat = useLiveChat(controller)
  const acknowledged = useRef(null)
  const flight = useRef(null)
  const timer = useRef(null)
  const needsRestore = useRef(!scope && Boolean(session?.active))
  const revision = useRef(0)
  const viewerCount = useRef(0)
  latest.current = design

  function remember(next) {
    saveOwner(next, scope)
    setSession(next)
  }

  function clearPublish() {
    acknowledged.current = null
    flight.current = null
    clearTimeout(timer.current)
    timer.current = null
  }

  function flush() {
    if (timer.current || flight.current || !acknowledged.current || !latest.current?.palette) return
    timer.current = setTimeout(() => {
      timer.current = null
      if (!acknowledged.current || flight.current) return
      const state = sharedDesign(latest.current)
      const changes = changesBetween(acknowledged.current, state)
      if (!Object.keys(changes).length) return
      const requestId = secret()
      if (controller.current?.send("publish", { requestId, baseVersion: revision.current, changes })) {
        flight.current = { state, requestId }
      }
    }, 200)
  }

  function open(current) {
    controller.current?.stop()
    chat.clear()
    clearPublish()
    setStatus("Reconnecting")
    controller.current = connect({
      id: current.id,
      authorize: async () => current.owner,
      onStatus(next) {
        setStatus(next)
        if (next === "Connected") {
          setError("")
          return
        }
        chat.clear()
        clearPublish()
        viewerCount.current = 0
        setInfo((previous) => previous && { ...previous, viewerCount: 0 })
        if (TERMINAL[next]) {
          remember(null)
          setInfo(null)
        } else if (messages[next]) setError(messages[next])
      },
      onEvent(event) {
        chat.receive(event)
        if (event.type === "snapshot") {
          if (needsRestore.current) {
            // Keep an equivalent local session, including its private uploads.
            const local = latest.current?.palette && sharedDesign(latest.current)
            if (!local || Object.keys(changesBetween(event.state, local)).length) {
              restoreDesign(event.state)
              latest.current = event.state
            }
            needsRestore.current = false
          }
          revision.current = event.designVersion
          acknowledged.current = event.state
          flight.current = null
          setInfo({ ...event, viewerCount: viewerCount.current })
          flush()
        }
        if (event.type === "ack" && flight.current?.requestId === event.requestId) {
          acknowledged.current = flight.current.state
          flight.current = null
          revision.current = event.designVersion
          flush()
        }
        if (event.type === "presence") {
          viewerCount.current = event.viewerCount
          setInfo((previous) => previous && { ...previous, viewerCount: event.viewerCount })
        }
        if (event.type === "policy") {
          setInfo((previous) => previous && event.policyVersion > previous.policyVersion ? { ...previous, ...event } : previous)
        }
        if (event.type === "error" && event.code === "conflict") {
          acknowledged.current = null
          flight.current = null
        }
        if (event.type === "error" && event.code === "invalid") {
          clearPublish()
          setError(messages.invalid)
        }
      },
    })
  }

  useEffect(() => {
    if (api && session?.active) open(session)
    return () => {
      controller.current?.stop()
      clearPublish()
    }
  }, [])

  useEffect(flush, [design])

  async function start(settings) {
    if (working || session?.active) return
    const current = session ?? { id: secret(16), owner: secret(), viewer: secret(), active: false }
    remember(current)
    setWorking(true)
    setStatus("Starting")
    setError("")
    try {
      await liveRequest("", { id: current.id, owner: current.owner, viewer: current.viewer, state: sharedDesign(latest.current), settings })
      const started = { ...current, active: true }
      remember(started)
      open(started)
      return true
    } catch (failure) {
      if (TERMINAL[failure.code]) remember(null)
      setError(failure.message)
      setStatus("Ready")
      return false
    } finally {
      setWorking(false)
    }
  }

  async function manage(action, settings) {
    if (!session?.active || working) return false
    setWorking(true)
    setError("")
    try {
      const update = action === "settings"
      const data = await liveRequest("/" + session.id + "/" + action,
        update ? { settings, expectedPolicyVersion: info.policyVersion } : {},
        { bearer: session.owner, method: update ? "PATCH" : "POST" })
      if (update) setInfo((previous) => previous && data.policyVersion >= previous.policyVersion ? { ...previous, ...data } : previous)
      else {
        controller.current?.stop()
        chat.clear()
        clearPublish()
        remember(null)
        setInfo(null)
        setStatus(data.code)
      }
      return true
    } catch (failure) {
      if (failure.code === "conflict") {
        const { permissions, policyVersion, expiresAt, passwordRequired } = failure
        setInfo((previous) => ({ ...previous, permissions, policyVersion, expiresAt, passwordRequired }))
      }
      if (TERMINAL[failure.code]) {
        controller.current?.stop()
        chat.clear()
        clearPublish()
        remember(null)
        setInfo(null)
        setStatus(failure.code)
      }
      setError(failure.message)
      return false
    } finally {
      setWorking(false)
    }
  }

  return { available: Boolean(api), enabled, setEnabled, session, status, info, chat, error, working, start, manage, retry: () => open(session) }
}

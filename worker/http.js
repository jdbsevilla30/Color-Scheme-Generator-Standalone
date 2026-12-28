import { MAX_BYTES } from "../src/live/protocol.js"

export const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" }

export function reply(data, status = 200) {
  return Response.json(data, { status, headers })
}

export function metric(event, dimensions = {}) {
  console.info({ event, ...dimensions })
}

export async function readBody(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > MAX_BYTES) throw new Error("Invalid body")
  const reader = request.body.getReader()
  const output = new Uint8Array(MAX_BYTES)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.length > MAX_BYTES) {
      await reader.cancel()
      throw new Error("Invalid body")
    }
    output.set(value, size)
    size += value.length
  }
  const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(output.subarray(0, size)))
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body")
  return body
}

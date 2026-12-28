export function isLiveFragment(hash) {
  return /^#live(?:=|$)/.test(hash)
}

export function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
}

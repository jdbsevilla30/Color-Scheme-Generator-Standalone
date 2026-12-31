import { useEffect, useRef } from "react"

// Wait for any menu that started the copy to finish returning focus.
export function useCopyFallback(request) {
  const field = useRef(null)
  useEffect(() => {
    if (!request) return
    const frame = requestAnimationFrame(() => {
      const input = field.current
      if (!input) return
      input.focus({ preventScroll: true })
      input.select()
      input.scrollIntoView({ block: "center" })
    })
    return () => cancelAnimationFrame(frame)
  }, [request])
  return field
}

import { useLayoutEffect, useState } from "react"
import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("chroma-theme")
      if (saved === "dark" || saved === "light") return saved
    } catch {
      // The theme still follows system preferences without storage.
    }
    return null
  })
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches)
  const dark = theme === null ? systemDark : theme === "dark"

  useLayoutEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)")
    const update = (event) => setSystemDark(event.matches)
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light"
  }, [dark])

  function toggle() {
    const next = dark ? "light" : "dark"
    setTheme(next)
    try {
      localStorage.setItem("chroma-theme", next)
    } catch {
      // The in-memory preference remains available.
    }
  }

  const label = dark ? "Switch to light theme" : "Switch to dark theme"
  return (
    <Tooltip label={label}>
      <Button type="button" variant="outline" size="icon" aria-label={label} onClick={toggle}>
        {dark ? <Sun /> : <Moon />}
      </Button>
    </Tooltip>
  )
}

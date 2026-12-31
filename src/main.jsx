import "@fontsource-variable/dm-sans"
import { createRoot } from "react-dom/client"
import { isLiveFragment } from "./live/fragment"
import { readViewer, saveViewer } from "./live/client"
import { readLiveFragment } from "./live/protocol"
import { takeProjectRoute } from "./projects/links"
import "./theme.css"
import "./workspace.css"
import "./studio.css"
import "./color-tools.css"
import "./website-customizer.css"

const location = new URL(window.location.href)
let viewer
if (isLiveFragment(location.hash)) {
  viewer = { ...(readLiveFragment(location.hash) ?? { invalid: true }), route: location.pathname + location.search }
  saveViewer(viewer)
  location.hash = ""
  history.replaceState(history.state, "", location)
} else if (!location.hash) {
  const stored = readViewer()
  if (stored?.route === location.pathname + location.search) viewer = stored
}

const root = createRoot(document.getElementById("root"))
if (viewer) {
  // Pasting a live link into an existing preview tab can change only the
  // fragment. Re-run the same link handling as a newly opened tab.
  window.addEventListener("hashchange", () => {
    if (isLiveFragment(window.location.hash)) window.location.reload()
  })
  const { Viewer } = await import("./live/viewer")
  root.render(<Viewer link={viewer} />)
} else {
  const route = takeProjectRoute()
  const [{ App }, { TooltipProvider }, { ProjectWorkspace }] = await Promise.all([
    import("./app"), import("./components/ui/tooltip"), import("./projects/workspace"),
  ])
  root.render(<TooltipProvider delayDuration={350}><ProjectWorkspace Editor={App} route={route} /></TooltipProvider>)
}

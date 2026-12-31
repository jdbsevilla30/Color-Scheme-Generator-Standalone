import { History } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { HARMONIES } from "@/lib/palette"

export function RecentPalettes({ history, onRestore }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" className="history-trigger" variant="ghost" aria-label="Recent palettes" title="Recent palettes"><History /> <span><span className="history-trigger-prefix">Recent </span>palettes</span></Button>
      </DialogTrigger>
      <DialogContent closeLabel="Close recent palettes">
        <DialogTitle asChild><h2 className="pr-10">Recent palettes</h2></DialogTitle>
        <DialogDescription className="subtle">
          {history.length ? "Restore colors, locks and palette settings. To restore website edits too, open Sessions." : "Generated, opened and edited palettes appear here."}
        </DialogDescription>
        {history.length > 0 && (
          <ul className="history-list">
            {history.map((snapshot, index) => (
              <li className="history-row" key={index}>
                <div className="min-w-0">
                  <div className="history-strip" role="img" aria-label={snapshot.colors.join(", ")}>
                    {snapshot.colors.map((color, position) => <i key={position} style={{ backgroundColor: color }} />)}
                  </div>
                  <p className="subtle">{snapshot.source === "image" ? "Image palette" : HARMONIES[snapshot.harmony]} · <span className="hex">{snapshot.seed}</span></p>
                </div>
                <DialogClose asChild>
                  <Button type="button" variant="outline" size="compact" aria-label={`Restore palette ${index + 1}, ${snapshot.seed}`} onClick={() => onRestore(snapshot)}>Restore</Button>
                </DialogClose>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

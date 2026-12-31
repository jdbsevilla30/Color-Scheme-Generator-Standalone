import { X } from "lucide-react"
import { Dialog as Primitive } from "radix-ui"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const Dialog = Primitive.Root
export const DialogTrigger = Primitive.Trigger
export const DialogClose = Primitive.Close
export function DialogTitle(props) {
  return <Primitive.Title data-slot="dialog-title" tabIndex={-1} {...props} />
}
export const DialogDescription = Primitive.Description

function focusStart(event) {
  const dialog = event.target
  const target = dialog.querySelector("[data-dialog-focus]") ?? dialog.querySelector('[data-slot="dialog-title"]')
  if (!target) return
  event.preventDefault()
  target.focus({ preventScroll: true })
}

export function DialogContent({ closeLabel, children, className = "", ...props }) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-30 bg-black/55" />
      <Primitive.Content onOpenAutoFocus={focusStart} className={cn("fixed top-1/2 left-1/2 z-40 max-h-[85dvh] w-[min(520px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-md border border-border bg-popover p-4 text-popover-foreground shadow-md", className)} {...props}>
        <div className="dialog-close absolute top-2 right-2 z-10">
          <Primitive.Close asChild>
            <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} title={closeLabel}><X /></Button>
          </Primitive.Close>
        </div>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  )
}

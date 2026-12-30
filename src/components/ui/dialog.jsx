import { X } from "lucide-react"
import { Dialog as Primitive } from "radix-ui"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export const Dialog = Primitive.Root
export const DialogTrigger = Primitive.Trigger
export const DialogClose = Primitive.Close
export const DialogTitle = Primitive.Title
export const DialogDescription = Primitive.Description

export function DialogContent({ closeLabel, children, className = "", ...props }) {
  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-30 bg-black/55" />
      <Primitive.Content className={cn("fixed top-1/2 left-1/2 z-40 max-h-[85dvh] w-[min(520px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-md border border-border bg-popover p-4 text-popover-foreground shadow-md", className)} {...props}>
        <div className="absolute top-2 right-2 z-10">
          <Tooltip label={closeLabel}>
            <Primitive.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={closeLabel}><X /></Button>
            </Primitive.Close>
          </Tooltip>
        </div>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  )
}

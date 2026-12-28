import { Check, ChevronDown } from "lucide-react"
import { Select as Primitive } from "radix-ui"
import { cn } from "@/lib/utils"

export const Select = Primitive.Root
export const SelectValue = Primitive.Value

/** @param {import("react").ComponentPropsWithRef<typeof Primitive.Trigger>} props */
export function SelectTrigger({ className, children, ...props }) {
  return (
    <Primitive.Trigger className={cn("flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-background px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&>span]:min-w-0 [&>span]:truncate", className)} {...props}>
      {children}
      <Primitive.Icon asChild><ChevronDown className="size-4 shrink-0 text-muted-foreground" /></Primitive.Icon>
    </Primitive.Trigger>
  )
}

export function SelectContent({ children }) {
  return (
    <Primitive.Portal>
      <Primitive.Content position="popper" sideOffset={5} className="z-20 max-h-(--radix-select-content-available-height) w-max min-w-(--radix-select-trigger-width) max-w-[calc(100vw-16px)] overflow-auto rounded-md border border-border bg-popover text-popover-foreground shadow-md">
        <Primitive.Viewport className="p-1">{children}</Primitive.Viewport>
      </Primitive.Content>
    </Primitive.Portal>
  )
}

/** @param {import("react").ComponentPropsWithRef<typeof Primitive.Item>} props */
export function SelectItem({ children, ...props }) {
  return (
    <Primitive.Item className="relative flex min-h-9 cursor-default items-center rounded-sm py-1 pr-8 pl-2 text-sm outline-none data-highlighted:bg-muted" {...props}>
      <Primitive.ItemText>{children}</Primitive.ItemText>
      <Primitive.ItemIndicator className="absolute right-2"><Check className="size-4" /></Primitive.ItemIndicator>
    </Primitive.Item>
  )
}

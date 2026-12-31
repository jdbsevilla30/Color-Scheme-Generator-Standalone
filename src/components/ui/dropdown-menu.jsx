import { DropdownMenu as Primitive } from "radix-ui"

export const DropdownMenu = Primitive.Root
export const DropdownMenuTrigger = Primitive.Trigger

export function DropdownMenuContent({ children }) {
  return (
    <Primitive.Portal>
      <Primitive.Content align="end" sideOffset={5} onCloseAutoFocus={event => {
        // A command can move focus to a new field before the menu finishes closing.
        if (event.target instanceof Node && document.activeElement !== document.body && !event.target.contains(document.activeElement)) {
          event.preventDefault()
        }
      }} className="z-20 max-h-(--radix-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  )
}

export function DropdownMenuItem({ children, ...props }) {
  return (
    <Primitive.Item className="flex min-h-9 cursor-default items-center rounded-sm px-2 text-sm outline-none data-highlighted:bg-muted" {...props}>
      {children}
    </Primitive.Item>
  )
}

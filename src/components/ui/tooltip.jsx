import { Tooltip as Primitive } from "radix-ui"

export const TooltipProvider = Primitive.Provider

export function Tooltip({ label, children }) {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content sideOffset={6} className="z-50 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground">
          {label}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  )
}

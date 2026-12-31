import { cva } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

const buttonSizes = {
  default: "h-10",
  icon: "size-10 p-0",
  compact: "h-9",
}

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-transparent px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        outline: "border-border bg-background text-foreground hover:bg-muted",
        ghost: "text-foreground hover:bg-muted",
      },
      size: buttonSizes,
    },
    defaultVariants: { variant: "default", size: "default" },
  },
)

/** @param {import("react").ComponentPropsWithRef<"button"> & import("class-variance-authority").VariantProps<typeof buttonVariants> & {asChild?: boolean}} props */
export function Button({ asChild, className, variant, size, ...props }) {
  if (import.meta.env.DEV && size !== undefined && !Object.hasOwn(buttonSizes, size)) {
    throw new Error(`Unknown button size "${size}". Use ${Object.keys(buttonSizes).join(", ")}.`)
  }
  const Component = asChild ? Slot.Root : "button"
  return <Component data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

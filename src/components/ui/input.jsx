import { cn } from "@/lib/utils"

/** @param {import("react").ComponentPropsWithRef<"input">} props */
export function Input({ className, ...props }) {
  return <input data-slot="input" className={cn("h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive", className)} {...props} />
}

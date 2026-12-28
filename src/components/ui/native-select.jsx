import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

/** @param {import("react").ComponentPropsWithRef<"select">} props */
export function NativeSelect({ className, children, ...props }) {
  return (
    <div className="relative min-w-0">
      <select data-slot="native-select" className={cn("h-10 w-full min-w-0 appearance-none rounded-md border border-border bg-background pr-8 pl-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", className)} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-3 right-2 size-4 text-muted-foreground" />
    </div>
  )
}

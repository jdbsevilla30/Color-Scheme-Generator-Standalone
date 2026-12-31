import { ChevronDown, Copy, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { formatPalette } from "@/lib/palette"

export function PaletteActions({ colors, copy, onShare, children }) {
  return (
    <div className="palette-actions">
      {children}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline"><Copy /> Copy palette <ChevronDown /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => copy(formatPalette(colors, "hex"), "Palette hex values")}>Plain hex</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(formatPalette(colors, "css"), "CSS custom properties")}>CSS custom properties</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button type="button" variant="outline" onClick={onShare}><Link2 /> Copy palette link</Button>
    </div>
  )
}

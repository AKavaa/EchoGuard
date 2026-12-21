import { AudioLines, CircleDot, Crosshair, Film } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AnalysisResult } from "@/lib/analysis"

export function SectionCards({ result }: { result: AnalysisResult | null }) {
  const flagged = result?.windows.filter((window) => window.stage2_label !== null)
  const counts = [
    {
      label: "Windows analysed",
      value: result ? result.windows.length : "—",
      icon: AudioLines,
      color: "text-muted-foreground",
    },
    {
      label: "Flagged windows",
      value: flagged ? flagged.length : "—",
      icon: CircleDot,
      color: "text-primary",
    },
    {
      label: "PUBG",
      value: flagged ? flagged.filter((window) => window.stage2_label === "PUBG").length : "—",
      icon: Film,
      color: "text-blue-700 dark:text-blue-300",
    },
    {
      label: "Controlled firearm",
      value: flagged
        ? flagged.filter((window) => window.stage2_label === "controlled_firearm").length
        : "—",
      icon: Crosshair,
      color: "text-amber-700 dark:text-amber-300",
    },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle>Analysis summary</CardTitle>
        <p className="text-xs text-muted-foreground">Counts across overlapping audio windows.</p>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3">
        {counts.map(({ label, value, icon: Icon, color }) => (
          <div className="rounded-lg border bg-background p-3" key={label}>
            <Icon className={`mb-2 size-4 ${color}`} strokeWidth={1.7} />
            <p className="text-[25px] leading-none font-semibold tabular-nums">{value}</p>
            <p className="mt-2 text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

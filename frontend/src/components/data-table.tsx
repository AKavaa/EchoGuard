import { useState } from "react"
import { ArrowUpRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatSource, formatTime } from "@/lib/analysis"
import type { AnalysisResult } from "@/lib/analysis"

interface ResultsProps {
  result: AnalysisResult | null
  selectedStart: number | null
  onSeek: (seconds: number) => void
}

export function DataTable({ result, selectedStart, onSeek }: ResultsProps) {
  const [filter, setFilter] = useState<"flagged" | "all">("all")
  const flagged = result?.windows.filter((window) => window.gunfire_score >= result.threshold) ?? []
  const rows = filter === "flagged" ? flagged : (result?.windows ?? [])

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Window predictions</h3>
        <div className="flex gap-1 rounded-md bg-muted p-1" aria-label="Filter results">
          {(["all", "flagged"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={filter === value ? "bg-background shadow-xs" : ""}
            >
              {value === "all" ? "All" : "Flagged"}{" "}
              {result && (value === "all" ? result.windows.length : flagged.length)}
            </Button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
          {result ? "No flagged audio windows." : "Analyse a video to view the model outputs."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Time range</TableHead>
                <TableHead>Stage 1 score</TableHead>
                <TableHead>Stage 2 prediction</TableHead>
                <TableHead className="text-right">Stage 2 score</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((window) => (
                <TableRow
                  key={window.start}
                  data-state={selectedStart === window.start ? "selected" : undefined}
                >
                  <TableCell>
                    <button
                      className="flex items-center gap-1.5 whitespace-nowrap font-medium tabular-nums text-primary hover:underline"
                      onClick={() => onSeek(window.start)}
                      type="button"
                    >
                      {formatTime(window.start)}–{formatTime(window.end)}{" "}
                      <ArrowUpRight className="size-3.5" />
                    </button>
                  </TableCell>
                  <TableCell className="tabular-nums">{window.gunfire_score.toFixed(3)}</TableCell>
                  <TableCell>
                    {window.stage2_label ? (
                      formatSource(window.stage2_label)
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {window.gunfire_score >= (result?.threshold ?? 0)
                          ? "Source unavailable"
                          : "Filtered"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {window.stage2_score?.toFixed(3) ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

import { useState } from "react"
import { ArrowUpRight, ListFilter } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatTime } from "@/lib/analysis"
import type { AnalysisResult, WindowPrediction } from "@/lib/analysis"

interface ResultsProps {
  result: AnalysisResult | null
  selectedStart: number | null
  onSeek: (window: WindowPrediction) => void
}

export function DataTable({ result, selectedStart, onSeek }: ResultsProps) {
  const [filter, setFilter] = useState<"flagged" | "all">("flagged")
  // A Stage 2 label means this window passed the Stage 1 threshold.
  const flagged = result?.windows.filter((window) => window.stage2_label !== null) ?? []
  const rows = filter === "flagged" ? flagged : (result?.windows ?? [])

  return (
    <Card id="results" className="scroll-mt-20">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle>Window results</CardTitle>
          <CardDescription>Review a flagged time range and its model scores.</CardDescription>
        </div>
        <div className="flex shrink-0 gap-1 rounded-lg bg-muted p-1" aria-label="Filter results">
          <Button
            size="sm"
            variant={filter === "flagged" ? "secondary" : "ghost"}
            onClick={() => setFilter("flagged")}
            aria-pressed={filter === "flagged"}
            className={filter === "flagged" ? "bg-background shadow-xs" : ""}
          >
            Flagged {result && flagged.length}
          </Button>
          <Button
            size="sm"
            variant={filter === "all" ? "secondary" : "ghost"}
            onClick={() => setFilter("all")}
            aria-pressed={filter === "all"}
            className={filter === "all" ? "bg-background shadow-xs" : ""}
          >
            All windows {result && result.windows.length}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
            <ListFilter className="size-5" strokeWidth={1.5} />
            {result
              ? "No windows passed the detection threshold."
              : "Upload and analyse a video to see results here."}
          </div>
        ) : (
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
                      onClick={() => onSeek(window)}
                      type="button"
                    >
                      {formatTime(window.start)}–{formatTime(window.end)}{" "}
                      <ArrowUpRight className="size-3.5" />
                    </button>
                  </TableCell>
                  <TableCell className="tabular-nums">{window.gunfire_score.toFixed(3)}</TableCell>
                  <TableCell>
                    {window.stage2_label === "PUBG" ? (
                      <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-300">
                        PUBG
                      </Badge>
                    ) : window.stage2_label === "controlled_firearm" ? (
                      <Badge
                        variant="outline"
                        className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      >
                        Controlled firearm
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Filtered</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {window.stage2_score?.toFixed(3) ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

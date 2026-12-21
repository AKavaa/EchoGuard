import { AudioLines } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatTime } from "@/lib/analysis"
import type { AnalysisResult, WindowPrediction } from "@/lib/analysis"

interface TimelineProps {
  result: AnalysisResult | null
  selectedStart: number | null
  onSeek: (window: WindowPrediction) => void
}

export function ChartAreaInteractive({ result, selectedStart, onSeek }: TimelineProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Detection timeline</CardTitle>
        <CardDescription>
          Stage 1 score for each scanned window. Select a bar to seek to its start time.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!result ? (
          <div className="flex min-h-44 flex-col items-center justify-center rounded-lg border border-dashed bg-muted/25 text-center text-muted-foreground">
            <AudioLines className="mb-2 size-6" strokeWidth={1.5} />
            <span className="text-sm">The timeline appears after analysis.</span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-primary" />
                Passing
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-slate-300 dark:bg-slate-500" />
                Filtered
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <span className="w-4 border-t border-dashed border-amber-600 dark:border-amber-400" />
                Threshold {result.threshold.toFixed(2)}
              </span>
            </div>
            <div className="mt-4 flex max-h-52 gap-1.5">
              <div
                aria-hidden
                className="flex h-40 shrink-0 flex-col justify-between text-[10px] tabular-nums text-muted-foreground"
              >
                <span>1.0</span>
                <span>0.5</span>
                <span>0.0</span>
              </div>
              <div className="relative min-w-0 flex-1 overflow-x-auto">
                <div
                  className="relative flex h-40 items-end gap-1 border-b bg-muted/20 px-1"
                  style={{ minWidth: Math.max(result.windows.length * 58, 100) }}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-amber-600/90 dark:border-amber-400/90"
                    style={{ bottom: `${result.threshold * 100}%` }}
                  />
                  {result.windows.map((window) => {
                    // Each bar represents one window, coloured by its detection result.
                    const flagged = window.stage2_label !== null
                    const selected = selectedStart === window.start
                    return (
                      <button
                        key={window.start}
                        type="button"
                        title={`${formatTime(window.start)}–${formatTime(window.end)} · ${window.gunfire_score.toFixed(3)}`}
                        aria-label={`Seek to ${formatTime(window.start)}, gunfire score ${window.gunfire_score.toFixed(3)}`}
                        aria-pressed={selected}
                        onClick={() => onSeek(window)}
                        className={`min-w-3 flex-1 cursor-pointer rounded-t-sm transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 ${flagged ? "bg-primary" : "bg-slate-300 dark:bg-slate-500"} ${selected ? "ring-2 ring-offset-1 ring-offset-background ring-primary" : ""}`}
                        style={{ height: `${Math.max(window.gunfire_score * 100, 1)}%` }}
                      />
                    )
                  })}
                </div>
                <div
                  className="mt-2 flex gap-1 px-1 text-[10px] tabular-nums text-muted-foreground"
                  style={{ minWidth: Math.max(result.windows.length * 58, 100) }}
                >
                  {result.windows.map((window) => (
                    <span className="flex-1 text-center" key={window.start}>
                      {formatTime(window.start)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

import { AudioLines, CircleCheck, Play } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatTime, intervalSource } from "@/lib/analysis"
import type { AnalysisResult, FlaggedInterval } from "@/lib/analysis"

interface FindingsProps {
  result: AnalysisResult | null
  intervals: FlaggedInterval[]
  selectedStart: number | null
  busy: boolean
  onSeek: (seconds: number) => void
}

export function FindingsPanel({ result, intervals, selectedStart, busy, onSeek }: FindingsProps) {
  return (
    <Card className="flex min-w-0 flex-col gap-0 self-stretch py-0">
      <CardHeader className="gap-1 border-b p-5">
        <CardTitle className="font-semibold">Gunfire-like sounds</CardTitle>
        {result && (
          <p className="text-xs tabular-nums text-muted-foreground">
            {intervals.length} flagged {intervals.length === 1 ? "interval" : "intervals"}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-5">
        {result && intervals.length > 0 ? (
          <div className="max-h-[32rem] min-h-0 space-y-3 overflow-y-auto">
            {intervals.map((interval) => {
              const selected = selectedStart === interval.start
              return (
                <button
                  key={interval.start}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`Review gunfire-like sound from ${formatTime(interval.start)} to ${formatTime(interval.end)}`}
                  onClick={() => onSeek(interval.start)}
                  className={`group flex w-full flex-col gap-3 rounded-lg border p-3.5 text-left transition-colors hover:border-primary/45 hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${selected ? "border-primary/50 bg-accent/50" : "border-border bg-background/35"}`}
                >
                  <span className="flex w-full items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-md bg-detection/10 text-detection">
                      <Play className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold tracking-tight tabular-nums">
                        {formatTime(interval.start)} – {formatTime(interval.end)}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {interval.windows.length} flagged{" "}
                        {interval.windows.length === 1 ? "window" : "windows"}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center justify-between gap-1 border-t pt-2.5 text-xs">
                    <span className="text-muted-foreground">Source estimate</span>
                    <span className="font-medium text-foreground">{intervalSource(interval)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="flex min-h-52 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
            {result ? (
              <CircleCheck className="size-7 text-muted-foreground" strokeWidth={1.5} />
            ) : (
              <AudioLines className="size-7 text-muted-foreground" strokeWidth={1.5} />
            )}
            <p className="text-sm font-medium">
              {busy ? "Analysing audio…" : result ? "No flagged intervals" : "No analysis yet"}
            </p>
            <p className="max-w-60 text-xs leading-relaxed text-muted-foreground">
              {busy
                ? "Results will appear here when the pipeline finishes."
                : result
                  ? "No windows passed the detection threshold."
                  : "Upload a video and run the analysis."}
            </p>
          </div>
        )}
      </CardContent>
      {result && intervals.length > 0 && (
        <div className="border-t px-5 py-3 text-xs leading-relaxed text-muted-foreground">
          Overlapping flagged windows are grouped into review intervals.
        </div>
      )}
    </Card>
  )
}

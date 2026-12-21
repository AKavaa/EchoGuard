import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatTime } from "@/lib/analysis"
import type { FlaggedInterval } from "@/lib/analysis"

interface TimelineProps {
  duration: number
  currentTime: number
  intervals: FlaggedInterval[]
  selectedStart: number | null
  onSeek: (seconds: number) => void
}

export function ReviewTimeline({
  duration,
  currentTime,
  intervals,
  selectedStart,
  onSeek,
}: TimelineProps) {
  const percent = (seconds: number) =>
    duration > 0 ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0
  const previous = intervals.findLast((interval) => interval.end <= currentTime)
  const next = intervals.find((interval) => interval.start > currentTime)

  return (
    <section aria-label="Detection timeline" className="border-t px-4 py-4 sm:px-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span>Timeline</span>
          <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <span className="size-2 rounded-sm bg-detection" /> Flagged audio
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous flagged interval"
            title="Previous flagged interval"
            disabled={!previous}
            onClick={() => previous && onSeek(previous.start)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="font-medium text-foreground">{formatTime(currentTime)}</span>
          <span>/</span>
          <span>{formatTime(duration)}</span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next flagged interval"
            title="Next flagged interval"
            disabled={!next}
            onClick={() => next && onSeek(next.start)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
      <div className="relative h-10 rounded-md border bg-muted/55 focus-within:ring-2 focus-within:ring-ring/50">
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.01}
          value={Math.min(currentTime, duration)}
          aria-label="Seek through video"
          aria-valuetext={formatTime(currentTime)}
          className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
          onChange={(event) => onSeek(Number(event.target.value))}
        />
        {intervals.map((interval) => (
          <button
            key={interval.start}
            type="button"
            title={`${formatTime(interval.start)}–${formatTime(interval.end)} · Gunfire-like sound`}
            aria-label={`Seek to flagged interval at ${formatTime(interval.start)}`}
            aria-pressed={selectedStart === interval.start}
            onClick={() => onSeek(interval.start)}
            className={`absolute inset-y-1 z-20 min-w-px cursor-pointer rounded-sm border border-detection/60 transition-colors hover:bg-detection/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-detection ${selectedStart === interval.start ? "bg-detection/75" : "bg-detection/35"}`}
            style={{
              left: `${percent(interval.start)}%`,
              width: `${percent(interval.end) - percent(interval.start)}%`,
            }}
          />
        ))}
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-y-1 z-30 w-0.5 -translate-x-1/2 rounded-full bg-foreground shadow-sm"
          style={{ left: `${percent(currentTime)}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{formatTime(0)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </section>
  )
}

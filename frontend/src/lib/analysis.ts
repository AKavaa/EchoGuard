export type SourceLabel = "PUBG" | "controlled_firearm"

// Mirrors the prediction data class used by the Python cascade.
export interface WindowPrediction {
  start: number
  end: number
  gunfire_score: number
  stage2_label: SourceLabel | null
  stage2_score: number | null
}

// Structure of the JSON returned by the analysis endpoint.
export interface AnalysisResult {
  filename: string
  duration: number
  threshold: number
  window_seconds: number
  windows: WindowPrediction[]
}

export interface FlaggedInterval {
  start: number
  end: number
  windows: WindowPrediction[]
}

// Combine overlapping flagged windows for review while retaining the original predictions.
export function groupFlaggedIntervals(result: AnalysisResult): FlaggedInterval[] {
  const flagged = result.windows
    .filter((window) => window.gunfire_score >= result.threshold)
    .sort((a, b) => a.start - b.start)
  const intervals: FlaggedInterval[] = []

  for (const window of flagged) {
    const previous = intervals.at(-1)
    if (previous && window.start <= previous.end) {
      previous.end = Math.max(previous.end, window.end)
      previous.windows.push(window)
    } else {
      intervals.push({ start: window.start, end: window.end, windows: [window] })
    }
  }

  return intervals
}

export function formatSource(label: SourceLabel | null) {
  if (label === "PUBG") return "PUBG"
  if (label === "controlled_firearm") return "Controlled firearm"
  return "Source unavailable"
}

export function intervalSource(interval: FlaggedInterval) {
  const sources = new Set(interval.windows.map((window) => window.stage2_label))
  return sources.size === 1 ? formatSource(interval.windows[0].stage2_label) : "Mixed predictions"
}

// Display timestamps as minutes, seconds and hundredths of a second.
export function formatTime(seconds: number) {
  const centiseconds = Math.round(seconds * 100)
  const minutes = Math.floor(centiseconds / 6000)
  const remainder = (centiseconds % 6000) / 100
  return minutes.toString().padStart(2, "0") + ":" + remainder.toFixed(2).padStart(5, "0")
}

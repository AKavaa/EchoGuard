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

// Display timestamps as minutes, seconds and hundredths of a second.
export function formatTime(seconds: number) {
  const centiseconds = Math.round(seconds * 100)
  const minutes = Math.floor(centiseconds / 6000)
  const remainder = (centiseconds % 6000) / 100
  return minutes.toString().padStart(2, "0") + ":" + remainder.toFixed(2).padStart(5, "0")
}

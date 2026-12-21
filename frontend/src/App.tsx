import { useEffect, useMemo, useRef, useState } from "react"
import type { DragEvent } from "react"
import { ChevronDown, CloudUpload, Film, LoaderCircle, Play, RotateCcw } from "lucide-react"
import { DataTable } from "@/components/data-table"
import { FindingsPanel } from "@/components/findings-panel"
import { ReviewTimeline } from "@/components/review-timeline"
import { SiteHeader } from "@/components/site-header"
import type { ConnectionStatus } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatTime, groupFlaggedIntervals } from "@/lib/analysis"
import type { AnalysisResult } from "@/lib/analysis"

const MAX_FILE_BYTES = 100 * 1024 * 1024

function App() {
  // Track the selected video, backend status and analysis results.
  const [status, setStatus] = useState<ConnectionStatus>("checking")
  const [media, setMedia] = useState<{ file: File; url: string } | null>(null)
  const [videoDuration, setVideoDuration] = useState<number | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [previewError, setPreviewError] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [selectedStart, setSelectedStart] = useState<number | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)

  // Check every five seconds whether the backend and models are ready.
  useEffect(() => {
    let active = true
    async function checkHealth() {
      try {
        const response = await fetch("/api/health")
        if (active) setStatus(response.ok ? "ready" : "unavailable")
      } catch {
        if (active) setStatus("unavailable")
      }
    }
    void checkHealth()
    const timer = window.setInterval(checkHealth, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  // Release the old preview URL when the selected video changes.
  const previewUrl = media?.url
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  // Validate the new video and clear its previous analysis state.
  function selectFile(file: File | undefined) {
    if (!file || busy) return
    if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|mkv|avi)$/i.test(file.name)) {
      setError("Choose a video file, such as MP4 or WebM.")
      return
    }
    if (!file.size || file.size > MAX_FILE_BYTES) {
      setError(file.size ? "Choose a video smaller than 100 MB." : "The selected file is empty.")
      return
    }
    setMedia({ file, url: URL.createObjectURL(file) })
    setVideoDuration(null)
    setCurrentTime(0)
    setPreviewError(false)
    setResult(null)
    setSelectedStart(null)
    setError("")
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    selectFile(event.dataTransfer.files[0])
  }

  async function analyse() {
    if (!media || busy || status !== "ready") return
    setBusy(true)
    setError("")
    setResult(null)
    setSelectedStart(null)
    try {
      // Send the original video to FastAPI as multipart form data.
      const body = new FormData()
      body.append("file", media.file)
      const response = await fetch("/api/analyze", { method: "POST", body })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        const message =
          typeof data?.detail === "string"
            ? data.detail
            : "Analysis failed. Check whether the API server is running."
        throw new Error(message)
      }
      // Store the JSON predictions for the timeline and results table.
      setResult((await response.json()) as AnalysisResult)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Analysis failed.")
    } finally {
      setBusy(false)
    }
  }

  const intervals = useMemo(() => (result ? groupFlaggedIntervals(result) : []), [result])
  const duration = Math.max(
    result?.duration ?? 0,
    videoDuration !== null && Number.isFinite(videoDuration) ? videoDuration : 0,
  )
  const activeInterval = intervals.find(
    (interval) => currentTime >= interval.start && currentTime < interval.end,
  )

  // Jump to a flagged range, an individual prediction or a point on the timeline.
  function seek(seconds: number) {
    setSelectedStart(seconds)
    const target = Math.min(Math.max(0, seconds), duration)
    if (video.current && Number.isFinite(video.current.duration)) {
      video.current.currentTime = Math.min(target, video.current.duration)
      setCurrentTime(video.current.currentTime)
    } else {
      setCurrentTime(target)
    }
  }

  return (
    <div className="min-h-svh bg-background">
      <SiteHeader status={status} />
      <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
        <section
          id="analysis"
          className="flex flex-wrap items-center justify-between gap-4 scroll-mt-24"
        >
          <div>
            <h1 className="text-[28px] font-semibold tracking-tight sm:text-3xl">Video review</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Detect and review gunfire-like audio in video.
            </p>
          </div>
          <Button
            disabled={!media || busy || status !== "ready"}
            onClick={analyse}
            className="h-10 min-w-36 rounded-lg px-4 font-medium"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4" />}
            {busy ? "Analysing…" : "Analyse video"}
          </Button>
        </section>

        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <Card className="min-w-0 gap-0 py-0">
            <CardHeader className="flex items-center justify-between gap-3 border-b p-4 sm:p-5">
              <div className="min-w-0">
                {media ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted/40 text-muted-foreground">
                      <Film className="size-4" strokeWidth={1.7} />
                    </span>
                    <div className="min-w-0">
                      <CardTitle className="truncate font-semibold" title={media.file.name}>
                        {media.file.name}
                      </CardTitle>
                      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                        {(media.file.size / (1024 * 1024)).toFixed(1)} MB
                        {videoDuration !== null && Number.isFinite(videoDuration)
                          ? ` · ${formatTime(videoDuration)}`
                          : ""}
                      </p>
                    </div>
                  </div>
                ) : (
                  <CardTitle className="font-semibold">Source video</CardTitle>
                )}
              </div>
              {media && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                  className="shrink-0"
                >
                  <RotateCcw className="size-3.5" /> Replace
                </Button>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
              <input
                ref={fileInput}
                type="file"
                accept="video/*,.mkv"
                className="sr-only"
                aria-label="Choose a video"
                disabled={busy}
                onChange={(event) => {
                  selectFile(event.target.files?.[0])
                  event.target.value = ""
                }}
              />
              {media ? (
                <div
                  className={`relative overflow-hidden rounded-lg border bg-black ${dragging ? "ring-2 ring-primary" : ""}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    if (!busy) setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                >
                  <video
                    key={media.url}
                    ref={video}
                    src={media.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="aspect-video max-h-[480px] w-full bg-black object-contain"
                    onLoadedMetadata={(event) => setVideoDuration(event.currentTarget.duration)}
                    onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                    onSeeked={(event) => setCurrentTime(event.currentTarget.currentTime)}
                    onError={() => setPreviewError(true)}
                  />
                  {dragging && (
                    <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/75 font-medium text-white">
                      Drop to replace the video
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  aria-label="Drop a video or browse files"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={`drop-zone flex min-h-64 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center transition-colors hover:border-primary/60 hover:bg-primary/5 sm:min-h-80 ${dragging ? "border-primary bg-primary/10" : "border-input bg-background/40"}`}
                >
                  <span className="grid size-12 place-items-center rounded-lg border bg-card text-muted-foreground">
                    <CloudUpload className="size-6" strokeWidth={1.6} />
                  </span>
                  <span className="text-base font-medium">Drop a video here</span>
                  <span className="-mt-2 text-xs text-muted-foreground">
                    MP4, WebM or MOV · up to 100 MB
                  </span>
                  <span className="rounded-md border bg-card px-3 py-1.5 text-xs font-medium">
                    Browse files
                  </span>
                </button>
              )}
              {previewError && (
                <p className="text-sm text-detection" role="status">
                  This browser cannot play the selected video. Its audio can still be analysed.
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              {busy ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Extracting audio and analysing windows…
                </p>
              ) : (
                result && (
                  <p role="status" className="text-xs text-muted-foreground">
                    Analysis complete · {formatTime(result.duration)} of audio
                  </p>
                )
              )}
            </CardContent>
            {result && (
              <ReviewTimeline
                duration={duration}
                currentTime={currentTime}
                intervals={intervals}
                selectedStart={activeInterval?.start ?? null}
                onSeek={seek}
              />
            )}
          </Card>

          <FindingsPanel
            result={result}
            intervals={intervals}
            selectedStart={activeInterval?.start ?? null}
            busy={busy}
            onSeek={seek}
          />
        </div>

        <details className="group min-w-0 rounded-lg border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-4 text-sm font-medium hover:bg-accent/30 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span>Technical details</span>
            <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
              {result && `${result.windows.length} analysed windows`}
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <div className="space-y-5 border-t p-4 sm:p-5">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Stage 1</dt>
                <dd className="mt-1 text-sm font-medium">Random Forest</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Stage 2</dt>
                <dd className="mt-1 text-sm font-medium">MLP</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Detection threshold</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {(result?.threshold ?? 0.51).toFixed(2)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Audio windows</dt>
                <dd className="mt-1 text-sm font-medium">
                  {result?.window_seconds ?? 3}s · 50% overlap
                </dd>
              </div>
            </dl>
            <DataTable result={result} selectedStart={selectedStart} onSeek={seek} />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Source labels and model scores are estimates for human review.
            </p>
          </div>
        </details>
      </main>
    </div>
  )
}

export default App

import { useEffect, useRef, useState } from "react"
import type { CSSProperties, DragEvent } from "react"
import {
  AudioWaveform,
  CloudUpload,
  Film,
  LoaderCircle,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react"
import { AppSidebar } from "@/components/app-sidebar"
import { ChartAreaInteractive } from "@/components/chart-area-interactive"
import { DataTable } from "@/components/data-table"
import { SectionCards } from "@/components/section-cards"
import { SiteHeader } from "@/components/site-header"
import type { ConnectionStatus } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { formatTime } from "@/lib/analysis"
import type { AnalysisResult, WindowPrediction } from "@/lib/analysis"

const MAX_FILE_BYTES = 100 * 1024 * 1024

function App() {
  // Track the selected video, backend status and analysis results.
  const [status, setStatus] = useState<ConnectionStatus>("checking")
  const [media, setMedia] = useState<{ file: File; url: string } | null>(null)
  const [videoDuration, setVideoDuration] = useState<number | null>(null)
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

  // Jump the video player to the start of the selected audio window.
  function seek(window: WindowPrediction) {
    setSelectedStart(window.start)
    if (video.current && Number.isFinite(video.current.duration)) {
      video.current.currentTime = Math.min(window.start, video.current.duration)
      video.current.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }
  }

  return (
    <SidebarProvider className="min-h-svh" style={{ "--sidebar-width": "15rem" } as CSSProperties}>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <SiteHeader status={status} />
        <main className="mx-auto flex w-full max-w-[1480px] flex-col gap-6 px-4 py-6 sm:px-7 lg:px-9">
          <section id="analysis" className="scroll-mt-20">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">
              Video analysis
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Screen video audio for gunfire-like events and review the predicted source.
            </p>
          </section>

          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <Card className="min-w-0">
              <CardHeader className="flex items-center justify-between">
                <div className="space-y-1">
                  <CardTitle>Source video</CardTitle>
                  <CardDescription>Choose a local video to analyse.</CardDescription>
                </div>
                {media && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    <RotateCcw className="size-3.5" />
                    Replace
                  </Button>
                )}
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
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
                    className={`relative overflow-hidden rounded-lg border bg-slate-950 ${dragging ? "ring-2 ring-primary" : ""}`}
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
                      className="aspect-video max-h-[360px] w-full bg-slate-950 object-contain"
                      onLoadedMetadata={() => setVideoDuration(video.current?.duration ?? null)}
                      onError={() => setPreviewError(true)}
                    />
                    {dragging && (
                      <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-950/75 font-medium text-white">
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
                    className={`drop-zone flex min-h-56 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 ${dragging ? "border-primary bg-primary/10" : "border-input bg-muted/35"}`}
                  >
                    <span className="grid size-12 place-items-center rounded-xl border bg-card shadow-xs text-primary">
                      <CloudUpload className="size-6" strokeWidth={1.7} />
                    </span>
                    <span className="font-medium text-foreground">Drop a video here</span>
                    <span className="-mt-2 text-xs text-muted-foreground">
                      MP4, WebM or MOV · up to 100 MB
                    </span>
                    <span className="rounded-md border bg-background px-3 py-1.5 text-xs font-medium shadow-xs">
                      Browse files
                    </span>
                  </button>
                )}
                {media && (
                  <div className="flex min-w-0 items-center gap-3 rounded-lg border px-3 py-2.5">
                    <Film className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{media.file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {(media.file.size / (1024 * 1024)).toFixed(1)} MB
                        {videoDuration !== null && Number.isFinite(videoDuration)
                          ? ` · ${formatTime(videoDuration)}`
                          : ""}
                      </p>
                    </div>
                  </div>
                )}
                {previewError && (
                  <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    {busy
                      ? "Extracting audio and analysing windows…"
                      : result
                        ? `Analysis complete · ${formatTime(result.duration)} of audio`
                        : "Local analysis with the existing models"}
                  </span>
                  <Button
                    disabled={!media || busy || status !== "ready"}
                    onClick={analyse}
                    className="min-w-32"
                  >
                    {busy ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Play className="size-4" />
                    )}
                    {busy ? "Analysing…" : "Analyse video"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-5">
              <SectionCards result={result} />
              <Card id="models" className="scroll-mt-20">
                <CardHeader>
                  <CardTitle>Model configuration</CardTitle>
                  <CardDescription>Current research baseline</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <AudioWaveform className="size-4" />
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-medium">Stage 1 · Random Forest</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Gunfire-like detection</p>
                    </div>
                    <span className="rounded-md bg-muted px-2 py-1 text-xs tabular-nums">
                      {(result?.threshold ?? 0.51).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      <ShieldCheck className="size-4" />
                    </span>
                    <div className="flex-1">
                      <p className="text-sm font-medium">Stage 2 · MLP</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        PUBG or controlled-firearm recording
                      </p>
                    </div>
                  </div>
                  <div className="rounded-lg border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                    {result?.window_seconds ?? 3}-second windows · 50% overlap
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <ChartAreaInteractive result={result} selectedStart={selectedStart} onSeek={seek} />
          <DataTable result={result} selectedStart={selectedStart} onSeek={seek} />
          <p className="text-xs text-muted-foreground">
            Predicted labels and scores are provided for human review.
          </p>
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default App

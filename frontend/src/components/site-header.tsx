import { AudioWaveform } from "lucide-react"
import { Separator } from "@/components/ui/separator"

export type ConnectionStatus = "checking" | "ready" | "unavailable"

export function SiteHeader({ status }: { status: ConnectionStatus }) {
  const labels = {
    checking: "Connecting",
    ready: "Pipeline ready",
    unavailable: "Pipeline unavailable",
  }
  return (
    <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-7 lg:px-9">
        <a
          href="#analysis"
          className="flex shrink-0 items-center gap-2.5 font-semibold tracking-tight"
        >
          <span className="grid size-8 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
            <AudioWaveform className="size-5" strokeWidth={1.8} />
          </span>
          <span className="text-base">EchoGuard</span>
        </a>
        <Separator
          orientation="vertical"
          className="mx-1 hidden data-[orientation=vertical]:h-5 sm:block"
        />
        <span className="hidden text-sm text-muted-foreground sm:inline">Audio review</span>
        <div
          role="status"
          className="ml-auto flex items-center gap-2 text-xs font-medium text-muted-foreground"
        >
          <span
            className={
              status === "ready"
                ? "size-2 rounded-full bg-emerald-500"
                : status === "checking"
                  ? "size-2 animate-pulse rounded-full bg-amber-400"
                  : "size-2 rounded-full bg-red-500"
            }
          />
          {labels[status]}
        </div>
      </div>
    </header>
  )
}

import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export type ConnectionStatus = "checking" | "ready" | "unavailable"

export function SiteHeader({ status }: { status: ConnectionStatus }) {
  const labels = {
    checking: "Connecting to pipeline",
    ready: "Pipeline ready",
    unavailable: "Pipeline unavailable",
  }
  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b bg-background/95 backdrop-blur">
      <div className="flex w-full items-center gap-2 px-4 lg:px-7">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
        <span className="text-sm font-medium">Analysis workspace</span>
        <div
          role="status"
          className="ml-auto flex items-center gap-2 text-xs font-medium text-muted-foreground"
        >
          <span
            className={
              status === "ready"
                ? "size-2 rounded-full bg-emerald-500"
                : status === "checking"
                  ? "size-2 rounded-full bg-amber-400 animate-pulse"
                  : "size-2 rounded-full bg-red-500"
            }
          />
          {labels[status]}
        </div>
      </div>
    </header>
  )
}

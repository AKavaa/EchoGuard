import { AudioWaveform, ChartColumn, Film, Layers } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"

const navigation = [
  { title: "Video analysis", href: "#analysis", icon: Film },
  { title: "Results", href: "#results", icon: ChartColumn },
  { title: "Model configuration", href: "#models", icon: Layers },
]

export function AppSidebar() {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="px-3 py-5 group-data-[collapsible=icon]:px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="h-12 hover:bg-transparent">
              <a href="#analysis" onClick={() => isMobile && setOpenMobile(false)}>
                <span className="flex aspect-square size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <AudioWaveform className="size-5" />
                </span>
                <span className="grid min-w-0 flex-1 text-left leading-tight">
                  <span className="text-[17px] font-semibold tracking-tight">EchoGuard</span>
                  <span className="mt-1 text-xs text-muted-foreground">Research workspace</span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="px-2">
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarMenu>
            {navigation.map(({ title, href, icon: Icon }, index) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton
                  asChild
                  tooltip={title}
                  className={index === 0 ? "bg-sidebar-accent font-medium text-primary" : ""}
                >
                  <a href={href} onClick={() => isMobile && setOpenMobile(false)}>
                    <Icon />
                    <span>{title}</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="px-5 py-5 group-data-[collapsible=icon]:hidden">
        <div className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">
          Audio analysis for human review
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

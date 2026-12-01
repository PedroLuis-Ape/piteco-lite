/**
 * The Lite's side menu on wide screens: the Personal side menu's look (PersonalSideNav) with the Lite destinations
 * only. No institution switcher, no MCP activity, no bug report, no Personal update badge.
 */
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { ThemeSwitch } from "@/components/layout/ThemeSwitch";
import { PitecoLogo } from "@/features/gamification/components/PitecoLogo";
import { ZoomButton } from "@/features/settings/ZoomControl";
import { isTypingTarget } from "@/features/study/lib/keyboardShortcuts";
import { setSideNavCollapsed, sideNavWidth, useSideNavCollapsed } from "@/hooks/useSideNavCollapsed";
import { cn } from "@/lib/utils";
import { navTone } from "@/lib/stickerTone";
import { APP_TABS } from "./liteTabs";
import { LiteUpdateBadge } from "../update/LiteUpdateBadge";

export function LiteSideNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const collapsed = useSideNavCollapsed();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.key.toLowerCase() !== "b" || isTypingTarget(event.target)) return;
      event.preventDefault();
      setSideNavCollapsed(!collapsed);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapsed]);

  const toggle = (
    <button
      type="button"
      onClick={() => setSideNavCollapsed(!collapsed)}
      aria-label={collapsed ? "Abrir o menu" : "Recolher o menu"}
      aria-expanded={!collapsed}
      title={collapsed ? "Abrir o menu (Ctrl+B)" : "Recolher o menu (Ctrl+B)"}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {collapsed ? <PanelLeftOpen className="h-5 w-5" aria-hidden="true" /> : <PanelLeftClose className="h-5 w-5" aria-hidden="true" />}
    </button>
  );

  return (
    <aside
      aria-label="Menu lateral"
      data-personal-sidenav=""
      data-collapsed={collapsed}
      style={{ width: sideNavWidth(collapsed) }}
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex flex-col gap-3 overflow-y-auto overflow-x-hidden border-r border-border bg-card py-4 transition-[width] duration-200 ease-out",
        collapsed ? "items-center px-2" : "px-3",
      )}
    >
      {collapsed ? toggle : (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2 text-lg font-extrabold" aria-label="Piteco Lite">
            <PitecoLogo className="h-7 w-7 shrink-0" />
            <span className="truncate">Piteco <span className="font-semibold text-muted-foreground">Lite</span></span>
          </div>
          {toggle}
        </div>
      )}
      <nav className={cn("flex flex-col gap-0.5", collapsed && "items-center")} aria-label="Páginas">
        {APP_TABS.map(({ id, label, icon: Icon, path }) => {
          const active = pathname === path || pathname.startsWith(`${path}/`);
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(path)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={collapsed ? label : undefined}
              className={cn(
                "flex h-11 items-center rounded-[10px] text-left font-bold transition-colors",
                collapsed ? "w-10 justify-center" : "w-full gap-2.5 px-3",
                active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" data-chip={navTone(id)} />
              {!collapsed && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </nav>
      <div className={cn("mt-auto flex flex-col gap-2.5", collapsed && "items-center")}>
        <LiteUpdateBadge showLabel={!collapsed} className={cn("justify-start", !collapsed && "w-full")} />
        <ZoomButton className={cn("justify-start gap-2", !collapsed && "w-full")} showLabel={!collapsed} />
        <ThemeSwitch compact={collapsed} />
      </div>
    </aside>
  );
}

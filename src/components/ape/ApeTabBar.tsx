import { MoreHorizontal } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useMemo, useState } from "react";
import { usePerformance } from "@/contexts/PerformanceContext";
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { isPersonalEdition } from "@/local/personalEdition";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { APP_TABS, getMobileMoreTabs, getMobilePrimaryTabs, type AppTab } from "./ApeTabBarModel";
import { navTone } from "@/lib/stickerTone";

function tabLabel(tab: AppTab, t: (key: string) => string): string {
  return "label" in tab && tab.label ? tab.label : t(tab.labelKey);
}

function isTabActive(pathname: string, path: string): boolean {
  if (pathname === path) return true;
  return path !== "/" && pathname.startsWith(path + "/");
}

function TabButton({
  tab,
  label,
  active,
  onSelect,
  mobile = false,
}: {
  tab: AppTab;
  label: string;
  active: boolean;
  onSelect: () => void;
  mobile?: boolean;
}) {
  const Icon = tab.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "space-ui-tab ape-interactive-surface ape-motion-menu-item relative flex flex-col items-center justify-center gap-1 rounded-2xl px-2",
        mobile ? "space-ui-mobile-tab h-[3.55rem] min-w-0 flex-1" : "h-[3.55rem] min-w-[62px] sm:min-w-[76px]",
        active ? "space-ui-tab-active text-foreground" : "text-muted-foreground",
      )}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      data-mobile-tab={mobile ? "true" : undefined}
    >
      <Icon className={cn("relative z-10 h-5 w-5", active && "scale-110")} strokeWidth={active ? 2.5 : 2} aria-hidden="true" data-chip={navTone(tab.id)} />
      <span className={cn("relative z-10 text-[11px] sm:text-xs", active ? "font-semibold" : "font-normal")}>{label}</span>
    </button>
  );
}

export function ApeTabBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { settings } = usePerformance();
  const personal = isPersonalEdition();
  const mobilePrimaryTabs = useMemo(() => getMobilePrimaryTabs(APP_TABS, personal), [personal]);
  const mobileMoreTabs = useMemo(() => getMobileMoreTabs(APP_TABS, personal), [personal]);
  const [moreOpen, setMoreOpen] = useState(false);

  const activeIndex = useMemo(() => {
    for (let i = 0; i < APP_TABS.length; i++) {
      const path = APP_TABS[i].path;
      if (location.pathname === path) return i;
      if (path !== "/" && location.pathname.startsWith(path + "/")) return i;
    }
    return -1;
  }, [location.pathname]);

  const mobileActiveIndex = useMemo(
    () => mobilePrimaryTabs.findIndex((tab) => isTabActive(location.pathname, tab.path)),
    [location.pathname, mobilePrimaryTabs],
  );

  const isActive = (path: string) => isTabActive(location.pathname, path);

  const isSuperImportRoute =
    location.pathname === "/import/super" ||
    /^\/turmas\/[^/]+\/import\/super\/?$/.test(location.pathname);

  const isActiveStudyRoute =
    isActiveStudyPath(location.pathname);

  // Full-screen study sessions already provide their own exit and navigation
  // controls. Keeping the global tab bar mounted steals valuable mobile height
  // and can cover the answer buttons at the bottom of the study surface.
  if (isSuperImportRoute || isActiveStudyRoute) return null;

  const moreActive = mobileMoreTabs.some((tab) => isActive(tab.path));
  const mobileSlotCount = mobilePrimaryTabs.length + (mobileMoreTabs.length > 0 ? 1 : 0);
  const navigateTo = (path: string) => {
    setMoreOpen(false);
    navigate(path);
  };

  return (
    <nav
      data-edition={isPersonalEdition() ? "personal" : undefined}
      aria-label="Navegação principal"
      className={cn(
        "space-ui-tabbar fixed bottom-0 left-0 right-0 z-50 safe-area-pb",
        "lg:sticky lg:top-[7rem] lg:bottom-auto lg:left-auto lg:right-auto lg:z-30 lg:self-start lg:shrink-0 lg:safe-area-pb-0",
        settings.backdropBlur ? "tab-bar-premium" : "bg-background border-t border-border",
      )}
    >
      <div className="relative flex h-[4.5rem] max-w-screen-xl mx-auto px-1 md:px-6">
        {settings.tabBarAnimations && activeIndex >= 0 && (
          <div
            className="space-ui-tabbar-indicator absolute top-0 h-[3px] rounded-b-full transition-all duration-300 ease-out"
            style={{
              width: `${100 / APP_TABS.length}%`,
              left: `${(activeIndex / APP_TABS.length) * 100}%`,
            }}
          />
        )}

        <div className="hidden h-full w-full items-center justify-around lg:flex lg:flex-col lg:gap-1">
          {APP_TABS.map((tab) => (
            <TabButton
              key={tab.id}
              tab={tab}
              label={tabLabel(tab, t)}
              active={isActive(tab.path)}
              onSelect={() => navigate(tab.path)}
            />
          ))}
        </div>

        <div className="flex h-full w-full items-center justify-around lg:hidden" data-mobile-nav="primary">
          {mobilePrimaryTabs.map((tab) => (
            <TabButton
              key={tab.id}
              tab={tab}
              label={tabLabel(tab, t)}
              active={isActive(tab.path)}
              onSelect={() => navigate(tab.path)}
              mobile
            />
          ))}
          {mobileMoreTabs.length > 0 && (
            <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "space-ui-tab space-ui-mobile-tab ape-interactive-surface ape-motion-menu-item relative flex h-[3.55rem] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-2",
                    moreActive ? "space-ui-tab-active text-foreground" : "text-muted-foreground",
                  )}
                  aria-label={t("nav.more", "Mais")}
                  aria-expanded={moreOpen}
                  data-mobile-more="true"
                >
                  <MoreHorizontal className="h-5 w-5" strokeWidth={moreActive ? 2.5 : 2} aria-hidden="true" />
                  <span className={cn("text-[11px] sm:text-xs", moreActive ? "font-semibold" : "font-normal")}>{t("nav.more", "Mais")}</span>
                </button>
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[min(78dvh,40rem)] rounded-t-3xl px-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
                <SheetHeader className="text-left">
                  <SheetTitle>{t("nav.more", "Mais opções")}</SheetTitle>
                </SheetHeader>
                <div className="mt-4 grid gap-2 overflow-y-auto overscroll-contain pb-2" data-mobile-nav="more">
                  {mobileMoreTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => navigateTo(tab.path)}
                      className={cn(
                        "flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left font-semibold transition-colors",
                        isActive(tab.path) ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card text-foreground hover:bg-muted",
                      )}
                      aria-current={isActive(tab.path) ? "page" : undefined}
                    >
                      <tab.icon className="h-5 w-5 shrink-0" aria-hidden="true" data-chip={navTone(tab.id)} />
                      <span>{tabLabel(tab, t)}</span>
                    </button>
                  ))}
                </div>
              </SheetContent>
            </Sheet>
          )}
          {settings.tabBarAnimations && mobileActiveIndex >= 0 && (
            <div
              className="pointer-events-none absolute left-0 top-0 h-[3px] rounded-b-full bg-primary transition-all duration-300 ease-out"
              style={{ width: `${100 / mobileSlotCount}%`, left: `${(mobileActiveIndex / mobileSlotCount) * 100}%` }}
              aria-hidden="true"
            />
          )}
        </div>
      </div>
    </nav>
  );
}

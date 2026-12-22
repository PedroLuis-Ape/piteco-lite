/**
 * Piteco Lite — the public edition's application shell (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md).
 *
 * The Lite build swaps src/App.tsx for this file (scripts/build/lite-edition-plugin.mjs), so the bundler never
 * reaches the routes, pages and integrations that only the Personal app and the web edition have. It keeps the
 * same providers as App.tsx so the shared study screens behave exactly as they do in the Personal app.
 */
import { lazy } from "react";
import { Navigate, Route, Routes, BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NavigationTrail } from "@/components/NavigationTrail";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PerformanceProvider } from "@/contexts/PerformanceContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { GlobalLayout } from "@/components/layout/GlobalLayout";
import { LazyErrorBoundary } from "@/components/LazyErrorBoundary";
import { PageTransition } from "@/components/PageTransition";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { RouteSuspense } from "@/components/RouteSuspense";
import { AuthHydrationGate } from "@/components/auth/AuthHydrationGate";
import { ListDirectionGate } from "@/features/study/components/ListDirectionGate";
import { LITE_HOME } from "./routes";
import { applyLiteTexts } from "./liteI18n";

applyLiteTexts();

const LiteHome = lazy(() => import("./home/LiteHome"));
const Folders = lazy(() => import("@/pages/Folders"));
const FolderWithExport = lazy(() => import("@/pages/FolderWithExport"));
const ListDetail = lazy(() => import("@/pages/ListDetail"));
const GamesHub = lazy(() => import("@/pages/GamesHub"));
const Study = lazy(() => import("@/pages/Study"));
const MixedStudy = lazy(() => import("@/pages/MixedStudy"));
const LiteCreatePage = lazy(() => import("./create/LiteCreatePage"));
const LiteImportPage = lazy(() => import("./import/LiteImportPage"));
const LiteBackupPage = lazy(() => import("./backup/LiteBackupPage"));
const Trash = lazy(() => import("@/pages/Trash"));
// The Lite has its own settings list (no account, sync, Personal update, MCP or AI activity).
const LiteSettings = lazy(() => import("./LiteSettings"));
const LiteAbout = lazy(() => import("./LiteAbout"));
const LiteHelpPage = lazy(() => import("./help/LiteHelpPage"));
const VoiceSettings = lazy(() => import("@/pages/VoiceSettings"));
const SoundSettings = lazy(() => import("@/pages/SoundSettings"));
const PerformanceSettings = lazy(() => import("@/pages/PerformanceSettings"));
const KeyboardShortcutsPage = lazy(() => import("@/pages/KeyboardShortcuts"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 5 * 60 * 1000, refetchOnWindowFocus: false, retry: 1 },
  },
});

/** Anything outside the Lite list opens the home screen instead of an error page. */
function LiteFallback() {
  return <Navigate to={LITE_HOME} replace />;
}

const LiteApp = () => (
  <QueryClientProvider client={queryClient}>
    <PerformanceProvider>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <LazyErrorBoundary>
            <BrowserRouter>
              {/* The path walked, for Voltar and Sair (lib/navigationPolicy), and each step's scroll. */}
              <NavigationTrail />
              <GlobalLayout>
                <AuthHydrationGate>
                  <RouteErrorBoundary>
                    <RouteSuspense>
                      <PageTransition>
                        <Routes>
                          <Route path="/" element={<Navigate to={LITE_HOME} replace />} />
                          <Route path="/dashboard" element={<LiteHome />} />
                          <Route path="/folders" element={<Folders />} />
                          <Route path="/folder/:id" element={<FolderWithExport />} />
                          <Route path="/list/:id" element={<ListDetail />} />
                          <Route path="/list/:id/games" element={<ListDirectionGate><GamesHub /></ListDirectionGate>} />
                          <Route path="/list/:id/study" element={<ListDirectionGate><Study /></ListDirectionGate>} />
                          <Route path="/list/:id/mixed-study" element={<ListDirectionGate><MixedStudy /></ListDirectionGate>} />
                          <Route path="/create" element={<LiteCreatePage />} />
                          <Route path="/import" element={<LiteImportPage />} />
                          <Route path="/local-backup" element={<LiteBackupPage />} />
                          <Route path="/trash" element={<Trash />} />
                          <Route path="/settings" element={<LiteSettings />} />
                          <Route path="/settings/voice" element={<VoiceSettings />} />
                          <Route path="/settings/sound" element={<SoundSettings />} />
                          <Route path="/settings/performance" element={<PerformanceSettings />} />
                          <Route path="/settings/shortcuts" element={<KeyboardShortcutsPage />} />
                          <Route path="/settings/about" element={<LiteAbout />} />
                          <Route path="/help" element={<LiteHelpPage />} />
                          <Route path="*" element={<LiteFallback />} />
                        </Routes>
                      </PageTransition>
                    </RouteSuspense>
                  </RouteErrorBoundary>
                </AuthHydrationGate>
              </GlobalLayout>
            </BrowserRouter>
          </LazyErrorBoundary>
        </TooltipProvider>
      </AuthProvider>
    </PerformanceProvider>
  </QueryClientProvider>
);

export default LiteApp;

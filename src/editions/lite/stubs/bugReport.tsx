/**
 * Lite replacement for src/features/bug-report/BugReport.tsx: the Lite sends no problem reports (no cloud, no
 * account). Same exports; nothing is rendered and nothing is sent.
 */
import type { ReactNode } from "react";

interface BugReportApi {
  open: () => void;
}

export function useBugReport(): BugReportApi | null {
  return null;
}

export function studyScreenName(pathname: string, _search: string): string {
  return /\/study/.test(pathname) ? "Estudo" : pathname;
}

export function BugReportProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function BugReportButton(_props: { className?: string; showLabel?: boolean }) {
  return null;
}

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { LIBRARY_CHANGE_SIGNAL_KEY } from "@/features/library/libraryChangeSignal";
import { isDesktopLocalRuntime } from "@/local";

/**
 * Emits a small revision number whenever source cards/lists or either
 * glossary authority changes.
 * Consumers can use it as a React key to reload their already-established
 * aggregate loaders without duplicating counting logic.
 *
 * Realtime is the primary path. Focus/visibility and a low-frequency timer are
 * fallbacks for browsers that suspended the socket or projects where a table
 * is temporarily absent from the realtime publication.
 */
export interface LibraryChangeRevisionOptions {
  /** Disable the low-frequency safety poll for consumers with explicit invalidation. */
  fallbackPolling?: boolean;
  /** Disable focus/visibility refreshes for consumers with explicit invalidation. */
  fallbackLifecycleEvents?: boolean;
}

export function shouldPollLibraryRevisionFallback(options?: LibraryChangeRevisionOptions): boolean {
  return options?.fallbackPolling !== false;
}

export function shouldRefreshOnLibraryLifecycle(options?: LibraryChangeRevisionOptions): boolean {
  return options?.fallbackLifecycleEvents !== false;
}

export function useLibraryChangeRevision(options: LibraryChangeRevisionOptions = {}): number {
  const { userId, status } = useAuth();
  const [revision, setRevision] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackPolling = shouldPollLibraryRevisionFallback(options);
  const fallbackLifecycleEvents = shouldRefreshOnLibraryLifecycle(options);

  const scheduleRefresh = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setRevision((value) => value + 1);
      debounceRef.current = null;
    }, 450);
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || !userId || isDesktopLocalRuntime()) return;

    const channel = supabase
      .channel(`library-counts:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "folders", filter: `owner_id=eq.${userId}` },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "lists", filter: `owner_id=eq.${userId}` },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "flashcards", filter: `user_id=eq.${userId}` },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "account_glossary", filter: `owner_id=eq.${userId}` },
        scheduleRefresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "folder_glossary", filter: `owner_id=eq.${userId}` },
        scheduleRefresh,
      )
      .subscribe();

    const handleFocus = () => {
      if (fallbackLifecycleEvents) scheduleRefresh();
    };
    const handleVisibility = () => {
      if (fallbackLifecycleEvents && document.visibilityState === "visible") scheduleRefresh();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LIBRARY_CHANGE_SIGNAL_KEY) scheduleRefresh();
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("storage", handleStorage);

    const fallbackInterval = fallbackPolling
      ? window.setInterval(() => {
        if (document.visibilityState === "visible") scheduleRefresh();
      }, 30_000)
      : null;

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (fallbackInterval !== null) window.clearInterval(fallbackInterval);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("storage", handleStorage);
      void supabase.removeChannel(channel);
    };
  }, [fallbackLifecycleEvents, fallbackPolling, scheduleRefresh, status, userId]);

  return revision;
}

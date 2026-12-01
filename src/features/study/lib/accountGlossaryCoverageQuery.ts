import type { QueryClient } from "@tanstack/react-query";

/** Query family for the account-level coverage report. */
export const ACCOUNT_GLOSSARY_COVERAGE_QUERY_KEY = ["account-glossary-coverage"] as const;

/**
 * Invalidate only the coverage domain after a source or glossary mutation.
 * The active scope refetches automatically; inactive scopes are marked stale
 * and are read from Supabase the next time they become active.
 */
export function invalidateAccountGlossaryCoverage(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: ACCOUNT_GLOSSARY_COVERAGE_QUERY_KEY });
}

import type { QueryClient } from "@tanstack/react-query";

/**
 * Every screen that shows Reforço content, by query-key prefix. A change of state in one place (a word confirmed, a
 * sentence signalled from the study card, a domain confirmed in the Central) must refresh all of them, or the other
 * tabs keep showing the item until the app is reopened.
 */
export const REINFORCEMENT_QUERY_PREFIXES = [
  ["reinforcement"],
  ["reinforcement-words"],
  ["word-collection"],
  ["word-reinforcement"],
  ["local-reinforcement-mastery-items"],
  ["local-reinforcement-mastery-counts"],
  ["local-reinforcement-mastery-signaled-count"],
  ["local-reinforcement-mastery-history"],
  ["local-reinforcement-mastery-card"],
  ["flashcards"],
  ["home-data"],
  ["study-resume"],
] as const;

export function invalidateReinforcementCaches(queryClient: QueryClient): Promise<void> {
  return Promise.all(REINFORCEMENT_QUERY_PREFIXES.map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] }))).then(() => undefined);
}

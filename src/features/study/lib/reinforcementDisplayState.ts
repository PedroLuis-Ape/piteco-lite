export function resolveReinforcementDisplayState(
  candidates: string[],
  activeIds: ReadonlySet<string>,
  overrides: ReadonlyMap<string, boolean>,
): boolean {
  for (const candidate of candidates) {
    const override = overrides.get(candidate);
    if (override !== undefined) return override;
  }
  return candidates.some((candidate) => activeIds.has(candidate));
}

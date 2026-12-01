/**
 * Reads the text timestamps that reach the study runtime.
 *
 * SQLite `datetime('now')` stores UTC without a zone designator. JavaScript reads
 * a zone-less "YYYY-MM-DD HH:MM:SS" as local time, which moves the instant by the
 * machine offset. This parser reads that exact SQLite form as UTC. Every other
 * string goes to Date.parse unchanged, so ISO values with `Z` or an explicit
 * offset keep their meaning. Unparseable input returns NaN, as Date.parse does.
 */
// Also the form synced rows come back in from Postgres, "YYYY-MM-DD HH:MM:SS.ffffff+00": still UTC.
const SQLITE_UTC_TEXT = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)(?:\+00(?::?00)?)?$/;

export function parseSqliteTimestamp(value: unknown): number {
  if (typeof value !== "string") return Number.NaN;
  const text = value.trim();
  const sqlite = SQLITE_UTC_TEXT.exec(text);
  return Date.parse(sqlite ? `${sqlite[1]}T${sqlite[2]}Z` : text);
}

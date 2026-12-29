// The year of the copyright line under the book, called by Reader.tsx with the reader's clock.
const publishedYear = 2026;

/** Returns the year to show: the current one, never earlier than publication when a device clock is wrong. */
export function copyrightYear(now: Date): number {
  return Math.max(publishedYear, now.getFullYear());
}

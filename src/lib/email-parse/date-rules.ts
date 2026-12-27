/**
 * Which year an email means when it gives a date without one.
 *
 * Booking emails usually say "Tuesday 5th January" and leave the year out. The
 * nearest one is always meant, so an email read in late December has to put
 * January in the next year, and one read in early January has to leave
 * December in the last.
 *
 * The choice is made here, month by month, so the model only looks it up.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** The year that puts the middle of `month` (1-12) closest to `today` (YYYY-MM-DD). */
export function nearestYear(month: number, today: string): number {
  const now = Date.parse(`${today}T00:00:00Z`);
  const year = Number(today.slice(0, 4));
  const gap = (y: number) => Math.abs(Date.UTC(y, month - 1, 15) - now);
  return [year - 1, year, year + 1].reduce((best, y) => (gap(y) < gap(best) ? y : best));
}

/** The date rule for the parsing prompt. `today` is YYYY-MM-DD. */
export function dateRule(today: string): string {
  const years = MONTHS.map((name, i) => `${name} ${nearestYear(i + 1, today)}`).join(", ");
  return (
    `For dates: today is ${today}. If the email gives a year, use it. ` +
    `If only day/month given, take the year from this list: ${years}. ` +
    `If no date found, use "${today}"`
  );
}

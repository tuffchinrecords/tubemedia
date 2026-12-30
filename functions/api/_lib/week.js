/* The week a vote belongs to: the Monday of its week in UTC, as YYYY-MM-DD.
   The live route, the local server and the chart scripts all use this one
   rule, so a week's votes are one bucket wherever they are counted. */
export const weekStartOf = (date) => {
  const d = date instanceof Date ? date : new Date(date || Date.now());
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};

/* "Dec 29, 2026" for the week starting on that Monday */
export const weekLabelOf = (week) => {
  const d = new Date(String(week || '') + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime())) return String(week || '');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

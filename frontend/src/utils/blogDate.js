const DAY = new Intl.DateTimeFormat('en-US', { day: '2-digit', timeZone: 'Asia/Kolkata' });
const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** "10 Nov 2026", in Indian time */
export function formatBlogDate(value) {
  const date = new Date(value);
  return `${DAY.format(date)} ${MONTH_YEAR.format(date)}`;
}

/** A day in this person's own time zone, as a date field wants it: "2026-12-29". */
export const dayValue = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

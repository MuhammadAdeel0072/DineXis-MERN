import { isUrdu } from '../i18n';

const locale = () => (isUrdu() ? 'ur-PK' : 'en-GB');
const text = (time, format) => new Date(time).toLocaleString(isUrdu() ? 'ur-PK' : 'en-US', format);
export const clock = (time) => text(time, { hour: 'numeric', minute: '2-digit' });
export const dateTime = (time) => `${new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}, ${clock(time)}`;
export const dayText = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const monthText = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' });

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toISODate(new Date());
}

export function addDays(iso: string, n: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Monday of the week containing iso */
export function weekStart(iso: string): string {
  const d = fromISODate(iso);
  const offset = (d.getDay() + 6) % 7;
  return addDays(iso, -offset);
}

export function dayName(iso: string): string {
  return DAY[fromISODate(iso).getDay()];
}

export function dayNum(iso: string): number {
  return fromISODate(iso).getDate();
}

export function prettyDate(iso: string): string {
  const d = fromISODate(iso);
  const t = today();
  if (iso === t) return `Today, ${MONTH[d.getMonth()]} ${d.getDate()}`;
  if (iso === addDays(t, 1)) return `Tomorrow, ${MONTH[d.getMonth()]} ${d.getDate()}`;
  return `${DAY[d.getDay()]}, ${MONTH[d.getMonth()]} ${d.getDate()}`;
}

export function monthRange(startIso: string): string {
  const s = fromISODate(startIso);
  const e = fromISODate(addDays(startIso, 6));
  if (s.getMonth() === e.getMonth()) return `${MONTH[s.getMonth()]} ${s.getDate()} to ${e.getDate()}`;
  return `${MONTH[s.getMonth()]} ${s.getDate()} to ${MONTH[e.getMonth()]} ${e.getDate()}`;
}

/** "15:30" -> "3:30 PM" */
export function prettyTime(hhmm: string | null): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${ampm}`;
}

export function timeToDate(hhmm: string | null, base = new Date()): Date {
  const d = new Date(base);
  const [h, m] = (hhmm ?? '08:00').split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

export function dateToTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function sortKey(date: string, time: string | null): string {
  return `${date} ${time ?? '99:99'}`;
}

export function timeAgo(isoTs: string): string {
  const diff = (Date.now() - new Date(isoTs).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  return `${Math.floor(diff / 86400)} d ago`;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

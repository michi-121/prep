// Sizes and dates as the app shows them (English, like the rest of its UI).

/** 113708 → "111 KB", 1428078 → "1.4 MB" */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  // 1023.6 KB would round to "1024 KB".
  if (Math.round(kb) < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  // As above: 1023.96 MB would become "1024.0 MB".
  return mb < 1023.95 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

/** A day as request.json writes it, YYYY-MM-DD, in the user's time zone. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export type ExamDay = {
  /** "today", "tomorrow", "in 6 days", "3 days ago" */
  text: string;
  /** Less than three days away. */
  soon: boolean;
  past: boolean;
  /** Until then; below 0 once it is over. */
  days: number;
};

/** How far away an exam is; null without a date or with one that does not exist. */
export function examDay(date: string | null, today = new Date()): ExamDay | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!m) return null;
  const [year, month, day] = m.slice(1).map(Number);
  const exam = Date.UTC(year, month - 1, day);
  // 2026-02-31 would quietly become 3 March.
  if (new Date(exam).getUTCMonth() !== month - 1 || new Date(exam).getUTCDate() !== day) return null;
  // Whole days between two calendar dates, whatever the clocks do in between.
  const days = Math.round((exam - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
  const count = (n: number) => (n === 1 ? '1 day' : `${n} days`);
  const text = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days > 0 ? `in ${count(days)}` : `${count(-days)} ago`;
  return { text, soon: days >= 0 && days < 3, past: days < 0, days };
}

/** 402 → "6:42", 3723 → "1:02:03" */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** A time that is soon, given in Unix seconds: "17:00", or "Mon, 17:00" on another day. */
export function formatTime(unix: number, now = new Date()): string {
  const at = new Date(unix * 1000);
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (localDate(at) === localDate(now)) return time;
  return `${at.toLocaleDateString('en-GB', { weekday: 'short' })}, ${time}`;
}

/** A moment, or one as Rust writes it: "29 Nov 2026, 14:05" */
export function formatWhen(when: Date | string): string {
  return new Date(when).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** "Fri, 4 Dec 2026" */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

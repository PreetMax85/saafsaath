const TZ = "Asia/Kolkata";
type D = Date | string;
const f = (o: Intl.DateTimeFormatOptions) => { const x = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, ...o }); return (d: D) => x.format(new Date(d)); };
export const fmtTime = f({ hour: "numeric", minute: "2-digit" });
export const fmtDay = f({ weekday: "short", day: "numeric", month: "short" });
export const fmtDate = f({ day: "numeric", month: "short", year: "numeric" });
export const fmtMonth = f({ month: "long", year: "numeric" });
const dayKey = f({ year: "numeric", month: "2-digit", day: "2-digit" });

export function fmtWhen(d: D, now = new Date()) {
  const day = dayKey(d) === dayKey(now) ? "Today" : dayKey(d) === dayKey(new Date(+now + 864e5)) ? "Tomorrow" : fmtDay(d);
  return `${day}, ${fmtTime(d)}`;
}
const shortDay = f({ weekday: "short" }), shortDate = f({ day: "numeric", month: "short" });
/** Short enough for a map pin: "Fri 6:45 am", or "14 Feb" when it's over a week away. */
export const fmtShort = (d: D, now = new Date()) => +new Date(d) - +now > 6 * 864e5 ? shortDate(d) : `${dayKey(d) === dayKey(now) ? "Today" : shortDay(d)} ${fmtTime(d)}`;
export function fmtDuration(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h} hr ${m} min` : `${h} hr`) : `${m} min`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
/** Only same-site paths are allowed as a redirect target. Browsers drop tabs and line breaks, so "/<tab>/x" would leave the site. */
export const safeNext = (n: unknown) => typeof n === "string" && /^\/(?![/\\])[^\s\\]*$/.test(n) ? n : "/";
/** Date and time in India, in the form date and time inputs take. */
export const inputsInIndia = (d: Date) => { const x = new Date(+d + 5.5 * 36e5).toISOString(); return { day: x.slice(0, 10), time: x.slice(11, 16) }; };
/** YYYY-MM-DD in India, for date inputs. */
export const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());

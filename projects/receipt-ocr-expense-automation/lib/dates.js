function parseDate(v) {
  const s = String(v ?? '').trim();
  if (typeof v === 'number' || /^\d{5}$/.test(s))
    return +s >= 20000 && +s <= 80000
      ? addDays('1899-12-30', Math.floor(+s))
      : null;
  let y, m, d, a;
  if (
    (a = s.match(
      /^(\d{4})[-/.](\d\d?)[-/.](\d\d?)(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/i,
    ))
  )
    [, y, m, d] = a;
  else if ((a = s.match(/^(\d\d?)[/-](\d\d?)[/-](\d{2}|\d{4})$/))) {
    [, m, d, y] = a;
    if (+m > 12 && +d <= 12) [m, d] = [d, m];
  } else {
    a = s
      .toLowerCase()
      .match(/^([a-z]+\.?|\d\d?)[ -]+([a-z]+\.?|\d\d?),?[ -]+(\d{2}|\d{4})$/);
    if (!a) return null;
    [, m, d, y] = a;
    if (+m) [m, d] = [d, m];
    m = m.replace(/\.$/, '').replace(/^sept$/, 'sep');
    m =
      'january february march april may june july august september october november december'
        .split(' ')
        .findIndex((n) => n === m || n.slice(0, 3) === m) + 1;
  }
  if (y.length === 2) y = '20' + y;
  if (!/^20\d\d$/.test(y) || !+d || !+m) return null;
  const date = y + '-' + String(m).padStart(2, '0') + '-' + d.padStart(2, '0');
  return new Date(Date.UTC(+y, +m - 1, +d)).toISOString().startsWith(date)
    ? date
    : null;
}
function addDays(d, n) {
  return new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}
function monthStart(d) {
  return d.slice(0, 8) + '01';
}
function daysInMonth(d) {
  return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
}
function zonedDateTime(instant, timeZone = 'Asia/Manila') {
  if (instant == null) return '';
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(instant))
        .map((x) => [x.type, x.value]),
    );
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  } catch {
    return '';
  }
}
function zonedDate(instant, timeZone = 'Asia/Manila') {
  return zonedDateTime(instant, timeZone).slice(0, 10);
}
// @exports parseDate, addDays, daysBetween, monthStart, daysInMonth, zonedDate, zonedDateTime

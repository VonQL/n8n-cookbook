const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('dates.js');
for (const [expected, values] of [
  [
    '2026-12-05',
    [
      '2026-12-05',
      '2026/12/05',
      '2026.12.05',
      '2026-12-05T23:10:00Z',
      '12/05/2026',
      '12-05-2026',
      '12/5/26',
      ' Dec. 5, 2026 ',
      'Dec 5, 2026',
      'December 5 2026',
      '5 Dec 2026',
      '05-Dec-2026',
      '5-DEC-26',
    ],
  ],
  ['2026-12-25', ['25/12/2026']],
  ['2026-09-05', ['Sept 5 2026']],
  ['2028-02-29', ['2028-02-29']],
  [
    null,
    [
      '2026-02-29',
      '2026-13-01',
      '1999-01-01',
      '2100-01-01',
      'Date: 12/05/2026',
      '12/05/2026 paid',
      12345,
      80001,
      null,
    ],
  ],
])
  for (const v of values)
    test(String(v), () => a.equal(l.parseDate(v), expected));
test('serial, UTC math and Manila', () => {
  for (const s of [46361, '46361'])
    a.equal(
      l.parseDate(s),
      new Date(Date.UTC(1899, 11, 30) + 46361 * 86400000)
        .toISOString()
        .slice(0, 10),
    );
  a.equal(l.daysBetween('2026-12-31', '2027-01-02'), 2);
  a.equal(l.addDays('2026-12-31', 1), '2027-01-01');
  a.equal(l.addDays('2028-03-01', -1), '2028-02-29');
  const t = '2026-12-05T17:30:00Z';
  a.equal(l.zonedDate(t), '2026-12-06');
  a.equal(l.zonedDateTime(t), '2026-12-06 01:30');
  a.equal(l.zonedDate('bad'), '');
});

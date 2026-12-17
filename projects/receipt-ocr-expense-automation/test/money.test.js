const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('money.js');
for (const [want, values] of [
  [
    123450,
    [
      '₱1,234.50',
      'PHP 1,234.50',
      'Php1234.5',
      'P 1,234.50',
      '1 234.50',
      '$1,234.50',
      '€1234.50',
      '£1234.50',
      '¥1234.50',
    ],
  ],
  [-123450, ['(1,234.50)', '1,234.50-']],
  [-5000, ['₱-50', '-PHP 50']],
  [123456, ['1.234,56', '1,234.56']],
  [1250, ['12,50']],
  [4900, ['USD 49.00', '49.00 USD']],
  [75, ['.75']],
  [123400, ['1,234']],
  [12345600, ['1,23,456']],
  [123456700, ['1.234.567']],
  [101, [1.005]],
  [-101, [-1.005]],
  [30, [0.1 + 0.2]],
  [123457, [1234.565]],
  [0, [1e-8]],
  [
    null,
    [
      'abc',
      '12.34.56',
      'N/A',
      'n/a',
      'none',
      '—',
      '-',
      '',
      NaN,
      Infinity,
      -Infinity,
      true,
      false,
      '12a',
      123456789012,
      1e10,
      null,
    ],
  ],
])
  for (const v of values) test('parse ' + v, () => a.equal(l.toCents(v), want));
test('multiply and display', () => {
  for (const n of [1, -1]) a.equal(l.multiplyCents(5, n * 0.5), 3 * n);
  a.equal(l.multiplyCents(null, 1), null);
  a.equal(l.fromCents(null), null);
  a.deepEqual([123450, -123450, 0, null].map(l.formatPhp), [
    '₱1,234.50',
    '-₱1,234.50',
    '₱0.00',
    '—',
  ]);
});

const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('money.js');
const fs = require('node:fs'),
  { execFileSync } = require('node:child_process'),
  { pdf } = require('../scripts/make-samples');
const samples = require('../samples/receipts.json');
test('deterministic receipts, totals, PDF structure', () => {
  function generate() {
    execFileSync(process.execPath, ['scripts/make-samples.js']);
    return samples.flatMap(({ id, route, lines, expected }) => {
      const base = 'samples/receipts/' + id;
      const txt = fs.readFileSync(base + '.txt', 'utf8');
      a.equal(txt, lines.join('\n') + '\n');
      a.deepEqual(lines.slice(-3), [
        '',
        '*** SAMPLE FOR DEMO ONLY ***',
        '*** NOT A VALID INVOICE ***',
      ]);
      a.equal(
        l.toCents(lines.find((x) => x.startsWith('TOTAL ')).slice(6)),
        expected.totalCents,
      );
      a.ok(
        lines.includes(expected.vendorName) &&
          lines.includes(expected.receiptDate),
      );
      a.equal(
        l.toCents(lines.find((x) => x.startsWith('VAT amount '))?.slice(11)),
        expected.vatAmountCents,
      );
      if (route === 'email_body') return [txt];
      const data = fs.readFileSync(base + '.pdf', 'latin1');
      a.ok(data.startsWith('%PDF-1.4') && data.endsWith('%%EOF\n'));
      const offset = Number(data.match(/startxref\n(\d+)/)[1]);
      a.equal(data.slice(offset, offset + 4), 'xref');
      const entries = [...data.matchAll(/(\d{10}) 00000 n /g)];
      a.equal(entries.length, 5);
      entries.forEach((m, i) =>
        a.ok(data.slice(+m[1]).startsWith(i + 1 + ' 0 obj')),
      );
      return [txt, data];
    });
  }
  a.deepEqual(generate(), generate());
  a.ok(pdf(['(x)\\₱Ω']).toString('latin1').includes('\\(x\\)\\\\P?'));
});
test('sample classifications and printed breakdowns', () => {
  const { resolveCategory } = loadLib('categories.js');
  a.equal(samples.length, 12);
  a.deepEqual(samples[0].lines, samples[8].lines);
  for (const { lines, expected, id } of samples) {
    const text = lines.join('\n');
    a.equal(!text.includes('QUOTATION'), expected.isReceipt, id);
    a.equal(text.includes('TOTAL USD') ? 'USD' : 'PHP', expected.currency, id);
    a.equal(
      text.includes('NON-VAT REG')
        ? 'non_vat'
        : text.includes('VAT REG')
          ? 'vat_registered'
          : 'unknown',
      expected.sellerVatStatus,
      id,
    );
    a.equal(
      resolveCategory({ vendorName: expected.vendorName, text }).code,
      expected.category,
      id,
    );
    const amount = (prefix) =>
      l.toCents(
        lines
          .find((x) => x.startsWith(prefix))
          ?.split(' ')
          .at(-1),
      ) ?? 0;
    if (expected.vatAmountCents !== null)
      a.equal(
        amount('VATable sales') +
          amount('VAT amount') +
          amount('VAT-exempt sales') +
          amount('Service charge'),
        expected.totalCents,
        id,
      );
    const items = lines
      .slice(lines.indexOf('') + 1)
      .filter(
        (x) =>
          !x.startsWith('VAT') &&
          !x.startsWith('TOTAL') &&
          /\d\.\d{2}$/.test(x),
      );
    a.equal(
      items.reduce((sum, x) => sum + l.toCents(x.split(' ').at(-1)), 0),
      expected.totalCents,
      id,
    );
  }
});

const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('claude.js');
const { scoreExtraction } = require('../scripts/eval-score');
test('vendor containment, rule overrides and null VAT', () => {
  const expected = {
    isReceipt: true,
    vendorName: 'PetroLuz',
    receiptDate: '2026-11-01',
    totalCents: 500,
    vatAmountCents: null,
    sellerVatStatus: 'unknown',
    category: 'FUEL',
    currency: 'PHP',
  };
  const n = l.normalizeExtraction({
    is_receipt: true,
    vendor_name: 'PetroLuz Fuels Inc.',
    receipt_date: expected.receiptDate,
    total: 5,
    category: 'OTHER',
  });
  a.equal(scoreExtraction(expected, n).correct, 8);
  a.equal(
    scoreExtraction(expected, { ...n, vendorName: 'X', totalCents: 0 }).correct,
    5,
  );
});

const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('tax.js');
const tax = (x) =>
  l.computeTax(
    {
      sellerVatStatus: 'vat_registered',
      currency: 'PHP',
      totalCents: 112000,
      ...x,
    },
    { vatRate: 0.12, fxRatesToPhp: { USD: 58.5 } },
  );
test('VAT', () => {
  a.deepEqual(tax({}), {
    currency: 'PHP',
    amountPhpCents: 112000,
    inputVatCents: 12000,
    netOfVatCents: 100000,
    vatableCents: 100000,
    flags: ['vat_computed'],
  });
  const printed = {
    totalCents: 56000,
    vatableSalesCents: 50000,
    vatAmountCents: 6000,
  };
  a.deepEqual(tax(printed).flags, []);
  a.deepEqual(
    tax({ ...printed, totalCents: 61600, serviceChargeCents: 5600 }).flags,
    [],
  );
  a.deepEqual(
    tax({
      totalCents: 100000,
      vatableSalesCents: 80000,
      vatAmountCents: 9600,
      vatExemptCents: 5000,
    }).flags,
    ['totals_mismatch'],
  );
  a.ok(tax({ ...printed, vatAmountCents: 0 }).flags.includes('vat_mismatch'));
  a.equal(tax({ vatableSalesCents: 50000 }).inputVatCents, 6000);
  a.equal(tax({ vatAmountCents: 12000 }).vatableCents, 100000);
  a.equal(tax({ totalCents: null }).inputVatCents, null);
  a.deepEqual(tax({ sellerVatStatus: 'unknown' }).flags, [
    'vat_status_unknown',
  ]);
  a.equal(tax({ sellerVatStatus: 'non_vat' }).inputVatCents, 0);
});
test('FX', () => {
  const r = tax({ currency: 'USD', totalCents: 4900 });
  a.equal(r.amountPhpCents, 286650);
  a.equal(r.inputVatCents, 0);
  a.deepEqual(r.flags, ['fx_converted']);
  a.deepEqual(tax({ currency: 'EUR' }).flags, ['foreign_currency_no_rate']);
});

// @include money.js
function computeTax(input, settings) {
  const {
    currency,
    totalCents: total,
    vatableSalesCents: sales,
    vatAmountCents: vat,
    sellerVatStatus,
  } = input;
  const flags = [],
    rate = settings.vatRate;
  const result = (amountPhpCents, inputVatCents, vatableCents = null) => ({
    currency,
    amountPhpCents,
    inputVatCents,
    vatableCents,
    netOfVatCents:
      amountPhpCents == null ? null : amountPhpCents - inputVatCents,
    flags,
  });
  if (total == null) return result(null, null);
  if (currency !== 'PHP') {
    const fx = settings.fxRatesToPhp?.[currency];
    flags.push(fx ? 'fx_converted' : 'foreign_currency_no_rate');
    return result(multiplyCents(total, fx), 0);
  }
  if (sellerVatStatus !== 'vat_registered') {
    if (sellerVatStatus !== 'non_vat') flags.push('vat_status_unknown');
    return result(total, 0);
  }
  const base =
    total - (input.vatExemptCents ?? 0) - (input.zeroRatedCents ?? 0);
  if (vat == null) {
    flags.push('vat_computed');
    if (sales != null) return result(total, multiplyCents(sales, rate), sales);
    const taxable = multiplyCents(base, 1 / (1 + rate));
    return result(total, base - taxable, taxable);
  }
  if (sales != null) {
    if (Math.abs(vat - multiplyCents(sales, rate)) > 100)
      flags.push('vat_mismatch');
    const diff = sales + vat - base;
    if (
      Math.abs(diff) > 100 &&
      Math.abs(diff + (input.serviceChargeCents ?? 0)) > 100
    )
      flags.push('totals_mismatch');
  }
  return result(total, vat, sales ?? base - vat);
}
// @exports computeTax

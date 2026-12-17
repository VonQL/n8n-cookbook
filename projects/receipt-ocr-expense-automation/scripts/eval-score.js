const { normalizeVendor, resolveCategory } =
  require('./bundle').loadLib('record.js');
function scoreExtraction(expected, normalized) {
  const fields = {};
  for (const k of [
    'isReceipt',
    'vendorName',
    'receiptDate',
    'totalCents',
    'vatAmountCents',
    'sellerVatStatus',
    'category',
    'currency',
  ])
    fields[k] = expected[k] === normalized[k];
  const a = normalizeVendor(expected.vendorName),
    b = normalizeVendor(normalized.vendorName);
  fields.vendorName = a === b || !!(a && b && (a.includes(b) || b.includes(a)));
  fields.category =
    expected.category ===
    resolveCategory({
      aiCategory: normalized.category,
      vendorName: normalized.vendorName,
      text: [
        normalized.description,
        ...(normalized.lineItems ?? []).map((i) => i.description),
      ].join(' '),
    }).code;
  return {
    fields,
    correct: Object.values(fields).filter(Boolean).length,
    total: 8,
  };
}
module.exports = { scoreExtraction };

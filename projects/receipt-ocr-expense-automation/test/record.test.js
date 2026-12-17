const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('settings.js', 'dedupe.js');
const settings = l.readIntakeSettings({
  spreadsheetId: 's',
  fxRatesToPhp: { USD: 58.5 },
});
function make(data = {}, item = {}) {
  return l.buildRecord(
    {
      rowId: 'r',
      messageId: 'm',
      extraction: {
        ok: true,
        data: {
          is_receipt: true,
          receipt_date: '2026-12-01',
          receipt_number: '001',
          vendor_name: 'A',
          category: 'FUEL',
          seller_vat_status: 'non_vat',
          confidence: 0.9,
          total: 1120,
          ...data,
        },
      },
      ...item,
    },
    settings,
    '2026-12-05T00:00Z',
  );
}
const mutations = {
  not_receipt: { is_receipt: false },
  payment_proof_only: {
    document_type: 'payment_confirmation',
    is_receipt: false,
  },
  multiple_receipts: { receipt_count: 2 },
  missing_vendor: { vendor_name: '' },
  missing_date: { receipt_date: null },
  missing_total: { total: null },
  future_date: { receipt_date: '2026-12-07' },
  stale_receipt: { receipt_date: '2026-06-10' },
  non_positive_total: { total: 0 },
  foreign_currency_no_rate: { currency: 'EUR' },
  totals_mismatch: {
    seller_vat_status: 'vat_registered',
    vat_amount: 60,
    vatable_sales: 500,
  },
  vat_mismatch: {
    seller_vat_status: 'vat_registered',
    vat_amount: 0,
    vatable_sales: 1120,
  },
  low_confidence: { confidence: 0.5 },
  uncategorized: { category: 'OTHER' },
  over_approval_limit: { total: 10001 },
  fx_converted: { currency: 'USD', total: 49 },
  vat_computed: { seller_vat_status: 'vat_registered' },
  vat_status_unknown: { seller_vat_status: 'unknown' },
  buyer_info_missing: { seller_vat_status: 'vat_registered' },
  no_receipt_number: { receipt_number: '' },
  ai_note: { notes: 'bad' },
};
for (const [code, { blocking }] of Object.entries(l.FLAGS))
  test(code, () => {
    let r = make(
      mutations[code],
      mutations[code]
        ? {}
        : code === 'ai_retried'
          ? { aiAttempts: 3 }
          : code === 'ocr_fallback'
            ? { ocrNote: 'bad' }
            : code === 'extraction_failed'
              ? { extraction: { ok: false, error: 'bad' } }
              : { flagCode: code, extraction: null },
    );
    if (code.includes('duplicate'))
      r = l.checkDuplicates(
        [make()],
        [
          make(code === 'duplicate' ? {} : { receipt_number: '' }, {
            rowId: 'first',
          }),
        ],
      )[0];
    a.ok(r._flags.some((f) => f.code === code));
    a.equal(
      r.Status,
      code === 'duplicate'
        ? 'duplicate'
        : blocking
          ? 'needs_review'
          : 'auto_approved',
    );
    if (code === 'extraction_failed') {
      a.equal(r.Category, 'OTHER');
      a.equal(r.Total, '');
      a.match(r['Review Reasons'], /bad/);
      a.equal(r._flags.length, 1);
    }
  });
test('columns and keys', () => {
  const r = make();
  a.deepEqual(
    Object.keys(r).filter((k) => !k.startsWith('_')),
    l.LEDGER_COLUMNS,
  );
  a.equal(r.Status, 'auto_approved');
  a.equal(r['Receipt Key'], 'n:a|1|2026-12-01|112000');
  a.equal(l.normalizeVendor('The Café & Co. Inc'), 'cafe and');
});
test('RAW confidence is numeric or blank after failure', () => {
  a.equal(make({ confidence: 0.945 }).Confidence, 0.95);
  a.equal(make({ confidence: 0 }).Confidence, 0);
  a.equal(
    make({}, { extraction: { ok: false, error: 'unavailable' } }).Confidence,
    '',
  );
});
test('nonreceipts and payment proofs have no category blocker', () => {
  for (const [document_type, code] of [
    ['other', 'not_receipt'],
    ['payment_confirmation', 'payment_proof_only'],
  ]) {
    const record = make({
      is_receipt: false,
      document_type,
      category: 'OTHER',
    });
    a.deepEqual(
      record._flags.map((f) => f.code),
      [code],
    );
  }
});
test('OCR fallback note survives a failed extraction', () => {
  const ocrNote = 'OCR failed (403); read by Claude vision instead';
  const record = make(
    {},
    { ocrNote, extraction: { ok: false, error: 'Overloaded' } },
  );
  a.equal(record.Notes, ocrNote);
  a.match(record['Review Reasons'], /Overloaded/);
  a.deepEqual(
    record._flags.map((f) => f.code),
    ['extraction_failed', 'ocr_fallback'],
  );
});

test('successful retries explain the attempt count without blocking approval', () => {
  for (const aiAttempts of [1, 2, 3]) {
    const row = make({}, { aiAttempts });
    a.equal(row.Status, 'auto_approved');
    a.equal(row.Notes, aiAttempts === 1 ? '' : 'read by AI after ' + aiAttempts + ' attempts');
  }
});

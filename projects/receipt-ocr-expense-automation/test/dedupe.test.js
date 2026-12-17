const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('dedupe.js');
const row = (id, num = '1', Status = 'approved') => ({
  'Row ID': id,
  'Receipt Key': 'v|' + num + '|2026-01-01|1000',
  Status,
  'Submitted By': 'a@b',
  'Processed At': '2026-01-01 08:30',
  _flags: [],
});
test('skip exact and possible', () => {
  const rows = [row('a'), row('a'), row('b'), row('c', '2'), row('d', '')];
  const out = l.checkDuplicates(rows, [{}]);
  a.deepEqual(
    out.map((r) => r._action),
    ['append', 'skip', 'append', 'append', 'append'],
  );
  a.deepEqual(
    out.map((r) => r.Status),
    ['approved', 'approved', 'duplicate', 'needs_review', 'needs_review'],
  );
  a.equal(
    out[2]['Review Reasons'],
    'Same receipt already logged as a (from a@b, 2026-01-01)',
  );
  a.equal(rows[2]._flags.length, 0);
  a.equal(l.checkDuplicates([row('a')], [row('a')])[0]._action, 'skip');
  a.equal(l.checkDuplicates([row('b')], [row('a')])[0].Status, 'duplicate');
  a.equal(
    l.checkDuplicates(
      [row('b')],
      [row('a', '1', ' Rejected '), row('c', '1', 'duplicate')],
    )[0].Status,
    'approved',
  );
});
test('earlier OCR submission wins over a later PDF from the same poll', () => {
  function record(rowId, time, extractionPath) {
    return l.buildRecord(
      {
        rowId,
        messageId: rowId,
        receivedAt: '2026-12-01 ' + time,
        attachmentKey: '2',
        extractionPath,
        extraction: {
          ok: true,
          data: {
            is_receipt: true,
            receipt_number: '9',
            receipt_date: '2026-12-01',
            vendor_name: 'PetroLuz',
            total: 100,
            confidence: 1,
            seller_vat_status: 'non_vat',
          },
        },
      },
      {
        timezone: 'Asia/Manila',
        maxReceiptAgeDays: 90,
        approvalLimitPhp: 10000,
        minConfidence: 0.8,
      },
      '2026-12-01T02:00Z',
    );
  }
  const input = [
    record('a', '09:05', 'pdf_text'),
    record('b', '09:00', 'gcp_vision'),
  ];
  const result = l.checkDuplicates(input, []);
  a.equal(input[0]['Row ID'], 'a');
  a.equal(result[0]._receivedAt, '2026-12-01 09:00');
  a.equal(result[0]._attachmentKey, '2');
  a.deepEqual(
    result.map((r) => [r['Row ID'], r.Status]),
    [
      ['b', 'auto_approved'],
      ['a', 'duplicate'],
    ],
  );
});
test('message, numeric attachment and stable ties with missing dates last', () => {
  const items = ['none', 'body', '10', '2', '2'].map((key, i) => ({
    ...row(String(i)),
    _attachmentKey: key,
    'Received At': '2026-12-01 09:00',
    'Message ID': 'b',
  }));
  const out = l.checkDuplicates(
    [
      row('missing'),
      ...items,
      { ...items[0], 'Message ID': 'a', 'Row ID': 'first' },
    ],
    [],
  );
  a.deepEqual(
    out.map((r) => r['Row ID']),
    ['first', '3', '4', '2', '1', '0', 'missing'],
  );
});

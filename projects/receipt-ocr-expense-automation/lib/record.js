// @include claude.js
// @include tax.js
const LEDGER_COLUMNS = [
  'Row ID',
  'Status',
  'Review Reasons',
  'Notes',
  'Receipt Date',
  'Vendor',
  'Vendor TIN',
  'VAT Status',
  'Doc Type',
  'Receipt No',
  'Category',
  'Category Name',
  'GL Account',
  'Description',
  'Currency',
  'Total',
  'Amount (PHP)',
  'VATable Sales',
  'Input VAT',
  'VAT-Exempt',
  'Zero-Rated',
  'Net of VAT',
  'Payment Method',
  'Reimbursable',
  'Project',
  'Submitted By',
  'Submitter Note',
  'Received At',
  'Source File',
  'Extraction Path',
  'Confidence',
  'AI Cost (USD)',
  'Receipt Key',
  'Message ID',
  'Email Link',
  'Processed At',
];
const FLAGS = {
  not_receipt: { blocking: true, label: 'not a receipt' },
  payment_proof_only: { blocking: true, label: 'payment proof only' },
  multiple_receipts: { blocking: true, label: 'multiple receipts' },
  missing_vendor: { blocking: true, label: 'missing vendor' },
  missing_date: { blocking: true, label: 'missing date' },
  missing_total: { blocking: true, label: 'missing total' },
  future_date: { blocking: true, label: 'future date' },
  stale_receipt: { blocking: true, label: 'stale receipt' },
  non_positive_total: { blocking: true, label: 'zero or negative total' },
  foreign_currency_no_rate: {
    blocking: true,
    label: 'no PHP rate for this currency',
  },
  totals_mismatch: { blocking: true, label: 'printed amounts do not add up' },
  vat_mismatch: { blocking: true, label: 'VAT differs from expected tax' },
  low_confidence: { blocking: true, label: 'low confidence' },
  uncategorized: { blocking: true, label: 'uncategorized' },
  over_approval_limit: { blocking: true, label: 'over approval limit' },
  extraction_failed: { blocking: true, label: 'extraction failed' },
  unsupported_file: { blocking: true, label: 'unsupported file' },
  unreadable_file: { blocking: true, label: 'unreadable file' },
  file_too_large: { blocking: true, label: 'file too large' },
  no_receipt_found: { blocking: true, label: 'no receipt found' },
  duplicate: { blocking: true, label: 'duplicate' },
  possible_duplicate: { blocking: true, label: 'possible duplicate' },
  fx_converted: { blocking: false, label: 'converted to PHP' },
  vat_computed: {
    blocking: false,
    label: 'VAT calculated from sales or total',
  },
  vat_status_unknown: { blocking: false, label: 'seller VAT status unknown' },
  buyer_info_missing: {
    blocking: false,
    label: 'buyer TIN missing or does not match',
  },
  no_receipt_number: { blocking: false, label: 'no receipt number printed' },
  ai_retried: { blocking: false, label: 'AI retry succeeded' },
  ai_note: { blocking: false, label: 'ai note' },
  ocr_fallback: { blocking: false, label: 'ocr fallback' },
};
function normalizeVendor(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replaceAll('&', ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(
      /\b(inc|incorporated|corp|corporation|co|company|ltd|opc|llc|the)\b/g,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}
function receiptKey({
  vendorTinDigits = '',
  vendorName,
  receiptNumber,
  receiptDate,
  totalCents,
}) {
  const name = normalizeVendor(vendorName),
    id =
      vendorTinDigits.length >= 9
        ? vendorTinDigits.slice(0, 9)
        : name
          ? 'n:' + name
          : '';
  const number = String(receiptNumber ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^0+(?=.)/, '');
  return !id && totalCents == null
    ? ''
    : [id, number, receiptDate, totalCents].join('|');
}
function buildRecord(item, settings, nowIso) {
  const today = zonedDate(nowIso, settings.timezone),
    flags = [],
    sub = item.submission ?? {},
    x = item.extraction;
  function add(code, message) {
    flags.push({
      code,
      blocking: FLAGS[code].blocking,
      message: message || FLAGS[code].label,
    });
  }
  if (item.flagCode) add(item.flagCode, item.reason);
  if (x && !x.ok) {
    const prefix =
      item.aiAttempts > 1
        ? 'extraction failed after ' + item.aiAttempts + ' attempts: '
        : 'extraction failed: ';
    add('extraction_failed', prefix + x.error);
  }
  const e = normalizeExtraction(x?.ok ? x.data : null),
    tax = computeTax(e, settings);
  const category = categoryByCode(
    resolveCategory({
      aiCategory: e.category,
      vendorName: e.vendorName,
      text: [e.description, ...e.lineItems.map((i) => i.description)].join(' '),
    }).code,
  );
  if (x?.ok) {
    if (e.documentType === 'payment_confirmation') add('payment_proof_only');
    else if (!e.isReceipt)
      add('not_receipt', 'not a receipt (' + e.documentType + ')');
    if (e.receiptCount > 1) add('multiple_receipts');
    if (!e.vendorName) add('missing_vendor');
    if (!e.receiptDate) add('missing_date');
    if (e.totalCents == null) add('missing_total');
    if (e.receiptDate > addDays(today, 1)) add('future_date');
    if (
      e.receiptDate &&
      daysBetween(e.receiptDate, today) > settings.maxReceiptAgeDays
    )
      add('stale_receipt');
    if (e.totalCents != null && e.totalCents <= 0) add('non_positive_total');
    for (const code of tax.flags) add(code);
    if (e.confidence < settings.minConfidence)
      add(
        'low_confidence',
        'confidence ' +
          e.confidence.toFixed(2) +
          ' below ' +
          settings.minConfidence.toFixed(2),
      );
    if (
      category.code === 'OTHER' &&
      !flags.some(
        ({ code }) => code === 'not_receipt' || code === 'payment_proof_only',
      )
    )
      add('uncategorized');
    if (tax.amountPhpCents > toCents(settings.approvalLimitPhp))
      add('over_approval_limit');
    if (
      e.sellerVatStatus === 'vat_registered' &&
      tax.amountPhpCents != null &&
      tax.amountPhpCents >= toCents(settings.buyerInfoThresholdPhp) &&
      (!e.buyerTin.digits ||
        (settings.companyTin &&
          e.buyerTin.digits.slice(0, 9) !== settings.companyTin.slice(0, 9)))
    )
      add('buyer_info_missing');
    if (!e.receiptNumber) add('no_receipt_number');
    if (item.aiAttempts > 1)
      add('ai_retried', 'read by AI after ' + item.aiAttempts + ' attempts');
    if (e.notes) add('ai_note', e.notes);
  }
  if (item.ocrNote) add('ocr_fallback', item.ocrNote);
  const messages = (blocking) =>
    flags
      .filter((f) => f.blocking === blocking)
      .map((f) => f.message)
      .join('; ');
  const values = [
    item.rowId,
    flags.some((f) => f.blocking) ? 'needs_review' : 'auto_approved',
    messages(true),
    messages(false),
    e.receiptDate,
    e.vendorName,
    e.vendorTin.display,
    x?.ok ? e.sellerVatStatus : '',
    x?.ok ? e.documentType : '',
    e.receiptNumber,
    category.code,
    x?.ok ? category.name : '',
    x?.ok ? category.glAccount : '',
    e.description,
    x?.ok ? e.currency : '',
    ...[
      e.totalCents,
      tax.amountPhpCents,
      tax.vatableCents,
      tax.inputVatCents,
      e.vatExemptCents,
      e.zeroRatedCents,
      tax.netOfVatCents,
    ].map(fromCents),
    x?.ok ? e.paymentMethod : '',
    sub.reimbursable == null ? '' : sub.reimbursable ? 'yes' : 'no',
    sub.projectCode,
    item.fromAddress,
    sub.note,
    item.receivedAt,
    item.fileName || (item.kind === 'email_body' ? 'email body' : ''),
    item.extractionPath || 'none',
    x?.ok ? Math.round((e.confidence + Number.EPSILON) * 100) / 100 : '',
    item.aiCostUsd ?? 0,
    x?.ok ? receiptKey({ ...e, vendorTinDigits: e.vendorTin.digits }) : '',
    item.messageId,
    'https://mail.google.com/mail/u/0/#all/' + item.messageId,
    zonedDateTime(nowIso, settings.timezone),
  ];
  return {
    ...Object.fromEntries(LEDGER_COLUMNS.map((c, i) => [c, values[i] ?? ''])),
    _flags: flags,
    _attachmentKey: item.attachmentKey ?? '',
    _receivedAt: item.receivedAt ?? '',
    _messageId: item.messageId ?? '',
    _threadId: item.threadId ?? '',
    _fromAddress: item.fromAddress ?? '',
    _vendorTinDigits: e.vendorTin.digits,
  };
}
// @exports FLAGS, LEDGER_COLUMNS, normalizeVendor, receiptKey, buildRecord

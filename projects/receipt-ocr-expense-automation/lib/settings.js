// @include util.js
// @include money.js
// @include categories.js
const settingDefaults = [
  {
    spreadsheetId: '',
    ledgerSheet: 'Ledger',
    companyName: 'Tala Logistics Inc.',
    companyTin: '',
    allowedSenders: '',
    ocrEngine: 'gcp_vision',
    model: 'claude-haiku-5-5',
    minConfidence: 0.8,
    approvalLimitPhp: 10000,
    maxReceiptAgeDays: 90,
    minOcrChars: 40,
    maxTextChars: 12000,
    minImageBytes: 15000,
    maxOcrBytes: 7000000,
    maxVisionBytes: 3700000,
    vatRate: 0.12,
    fxRatesToPhp: '{}',
    buyerInfoThresholdPhp: 1000,
    processedLabelId: '',
    sendAcknowledgement: true,
    timezone: 'Asia/Manila',
  },
  {
    spreadsheetId: '',
    ledgerSheet: 'Ledger',
    recipients: '',
    companyName: 'Tala Logistics Inc.',
    timezone: 'Asia/Manila',
    budgetsPhp: '{}',
    aiCommentary: true,
    model: 'claude-haiku-5-5',
    minutesPerReceipt: 4,
    hourlyCostPhp: 250,
    outlierMultiple: 3,
  },
];
function readSettings(raw, digest) {
  const s = {},
    errors = [];
  for (const [k, def] of Object.entries(settingDefaults[+digest])) {
    let v = raw?.[k];
    if (
      v == null ||
      (typeof v === 'string' && !v.trim()) ||
      (typeof v === 'string' && v.includes('REPLACE_ME'))
    )
      v = def;
    if (typeof def === 'number') {
      v = Number(String(v).replace(/[,\s]/g, '') || 'NaN');
      if (
        !Number.isFinite(v) ||
        v < 0 ||
        (['vatRate', 'minConfidence'].includes(k) && v > 1) ||
        (k === 'maxTextChars' && v < 500) ||
        (k === 'minOcrChars' && v < 1) ||
        (!v &&
          ![
            'vatRate',
            'minConfidence',
            'buyerInfoThresholdPhp',
            'minImageBytes',
            'minutesPerReceipt',
            'hourlyCostPhp',
          ].includes(k))
      )
        errors.push(k);
    } else if (typeof def === 'boolean') {
      const b = String(v).trim().toLowerCase();
      if (!/^(true|false|yes|no|1|0)$/.test(b)) errors.push(k);
      v = ['true', 'yes', '1'].includes(b);
    } else if (['budgetsPhp', 'fxRatesToPhp'].includes(k)) {
      try {
        const obj = typeof v === 'string' ? JSON.parse(v) : v;
        if (!obj || typeof obj !== 'object' || Array.isArray(obj))
          throw Error();
        v = {};
        for (const [key, rawValue] of Object.entries(obj)) {
          const value =
            typeof rawValue === 'string' &&
            /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(rawValue.trim())
              ? Number(rawValue)
              : rawValue;
          const code = key.trim().toUpperCase();
          if (
            !Number.isFinite(value) ||
            (digest
              ? !categoryByCode(code) || value < 0 || toCents(value) == null
              : value <= 0)
          )
            throw Error();
          v[code] = value;
        }
      } catch {
        errors.push(k);
        v = {};
      }
    } else v = String(v).trim();
    s[k] = v;
  }
  if (!s.spreadsheetId) errors.push('spreadsheetId');
  try {
    new Intl.DateTimeFormat('en', { timeZone: s.timezone });
  } catch {
    errors.push('timezone');
  }
  if (digest) {
    s.recipients = parseCsvList(s.recipients);
    if (!s.recipients.length || s.recipients.some((x) => !x.includes('@')))
      errors.push('recipients');
    s.budgetsCents = Object.fromEntries(
      CATEGORIES.map((c) => [
        c.code,
        toCents(s.budgetsPhp[c.code] ?? c.monthlyBudgetPhp),
      ]),
    );
  } else {
    s.allowedSenders = parseCsvList(
      parseCsvList(s.allowedSenders).map((x) => x.replace(/^@/, '')),
    );
    s.companyTin = s.companyTin.replace(/\D/g, '');
    s.ocrEngine = s.ocrEngine.toLowerCase();
    if (!['gcp_vision', 'claude_vision'].includes(s.ocrEngine))
      errors.push('ocrEngine');
  }
  if (errors.length)
    throw Error(
      'Open the ' +
        (digest ? 'Digest ' : '') +
        'Settings node and fix: ' +
        errors.join(', '),
    );
  return s;
}
function readIntakeSettings(raw) {
  return readSettings(raw, false);
}
function readDigestSettings(raw) {
  return readSettings(raw, true);
}
// @exports readIntakeSettings, readDigestSettings

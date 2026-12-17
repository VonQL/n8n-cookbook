const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('settings.js');
const base = { spreadsheetId: 's' };
test('defaults and parsing', () => {
  const s = l.readIntakeSettings({
    ...base,
    allowedSenders: '@EX.co; a@b',
    approvalLimitPhp: '10,000',
    sendAcknowledgement: 'no',
    fxRatesToPhp: '{"usd":58}',
  });
  a.equal(s.minConfidence, 0.8);
  a.equal(s.approvalLimitPhp, 10000);
  a.equal(s.fxRatesToPhp.USD, 58);
  a.equal(s.sendAcknowledgement, false);
  a.deepEqual(s.allowedSenders, ['ex.co', 'a@b']);
});
test('all errors', () => {
  for (const [key, v] of Object.entries({
    spreadsheetId: 'REPLACE_ME_ID',
    fxRatesToPhp: 'bad',
    ocrEngine: 'x',
    timezone: 'bad',
    minConfidence: 2,
  }))
    a.throws(
      () => l.readIntakeSettings({ ...base, [key]: v }),
      new RegExp('Open the Settings node and fix: .*' + key),
    );
});
test('digest overrides', () => {
  const raw = { ...base, recipients: 'A@B, c@d', budgetsPhp: { fuel: 50 } };
  const s = l.readDigestSettings(raw);
  a.deepEqual(s.recipients, ['a@b', 'c@d']);
  a.equal(s.budgetsCents.FUEL, 5000);
  a.equal(Object.keys(s.budgetsCents).length, 15);
  for (const budgetsPhp of [{ x: 1 }, { FUEL: -1 }])
    a.throws(() => l.readDigestSettings({ ...raw, budgetsPhp }), /budgetsPhp/);
  a.throws(
    () => l.readDigestSettings({ ...base, recipients: 'bad' }),
    /Digest Settings.*recipients/,
  );
});
test('numeric strings in rate and budget maps', () => {
  const intake = (value) =>
    l.readIntakeSettings({ ...base, fxRatesToPhp: { usd: value } });
  const digest = (value) =>
    l.readDigestSettings({
      ...base,
      recipients: 'a@b',
      budgetsPhp: { fuel: value },
    });
  for (const value of ['58.5', '58.50', ' 58.5 ']) {
    a.equal(intake(value).fxRatesToPhp.USD, 58.5);
    a.equal(digest(value).budgetsCents.FUEL, 5850);
  }
  for (const value of ['abc', '', '  ', '-1', -1, [], ['58'], false, null]) {
    a.throws(() => intake(value), /fxRatesToPhp/);
    a.throws(() => digest(value), /budgetsPhp/);
  }
  for (const value of [0, '0']) a.throws(() => intake(value), /fxRatesToPhp/);
});

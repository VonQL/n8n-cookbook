const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('settings.js', 'ack.js');
test('groups and reply restrictions', () => {
  const s = l.readIntakeSettings({
    spreadsheetId: 's',
    allowedSenders: 'ex.ph',
    processedLabelId: 'label',
  });
  const r = {
    _messageId: 'm',
    _fromAddress: 'a@ex.ph',
    Vendor: '<x>',
    Status: 'auto_approved',
    _action: 'append',
    'Amount (PHP)': 500,
  };
  const [one, two] = l.groupByMessage(
    [
      r,
      { ...r, _messageId: 'n', _action: 'skip' },
      { ...r, _action: 'skip', Vendor: 'hidden' },
    ],
    s,
  );
  a.ok(one.sendAck && one.addLabel);
  a.equal(one.skippedCount, 1);
  a.equal(two.sendAck, false);
  a.match(one.ackHtml, /&lt;x&gt;/);
  a.doesNotMatch(one.ackHtml, /hidden/);
  a.match(one.ackText, /₱500.00.*logged ✓/);
  for (const changes of [
    { sendAcknowledgement: false },
    { allowedSenders: [] },
    { allowedSenders: ['other'] },
  ])
    a.equal(l.groupByMessage([r], { ...s, ...changes })[0].sendAck, false);
});
test('unreadable submissions omit blank categories and use an accurate intro', () => {
  const r = {
    Vendor: '',
    'Category Name': '',
    'Amount (PHP)': '',
    Status: 'needs_review',
    'Review Reasons': 'no receipt attachment',
  };
  const ack = (rows) => l.buildAckEmail(rows, { companyName: 'C' });
  const mail = ack([r]);
  for (const output of [mail.text, mail.html]) {
    a.ok(output.includes('We could not read a receipt from your email.'));
    a.ok(
      output.includes(
        'Unknown vendor — amount unreadable — needs review: no receipt attachment',
      ),
    );
  }
  for (const other of [{ Vendor: 'A' }, { 'Amount (PHP)': 0 }])
    a.ok(
      ack([r, other]).text.startsWith(
        'We received 2 receipt(s) from your email.',
      ),
    );
});

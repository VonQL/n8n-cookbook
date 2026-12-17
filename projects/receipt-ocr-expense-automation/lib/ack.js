// @include intake.js
// @include money.js
function buildAckEmail(records, { companyName }) {
  const readable = records.some(
    (r) =>
      r.Vendor?.trim() ||
      toCents(r['Amount (PHP)']) != null ||
      toCents(r.Total) != null,
  );
  const intro = readable
      ? 'We received ' + records.length + ' receipt(s) from your email.'
      : 'We could not read a receipt from your email.',
    footer =
      'This is an automated reply from the ' +
      companyName +
      ' expense automation.';
  const lines = records.map((r) => {
    const cents = toCents(r['Amount (PHP)']);
    return [
      r.Vendor || 'Unknown vendor',
      cents == null ? 'amount unreadable' : formatPhp(cents),
      r['Category Name']?.trim(),
      r.Status === 'auto_approved'
        ? 'logged ✓'
        : (r.Status === 'duplicate' ? 'duplicate: ' : 'needs review: ') +
          r['Review Reasons'],
    ]
      .filter(Boolean)
      .join(' — ');
  });
  return {
    text: [intro, ...lines.map((s, i) => i + 1 + '. ' + s), footer].join('\n'),
    html:
      '<p>' +
      escapeHtml(intro) +
      '</p><ol>' +
      lines.map((s) => '<li>' + escapeHtml(s) + '</li>').join('') +
      '</ol><p>' +
      escapeHtml(footer) +
      '</p>',
  };
}
function groupByMessage(records, settings) {
  const groups = new Map();
  for (const r of records) {
    if (!groups.has(r._messageId)) groups.set(r._messageId, []);
    groups.get(r._messageId).push(r);
  }
  return [...groups].map(([messageId, rows]) => {
    const { _threadId: threadId, _fromAddress: fromAddress } = rows[0],
      appended = rows.filter((r) => r._action === 'append'),
      ack = buildAckEmail(appended, settings),
      label = settings.processedLabelId;
    return {
      messageId,
      threadId,
      fromAddress,
      appendedCount: appended.length,
      skippedCount: rows.length - appended.length,
      addLabel: !!label,
      labelIds: label ? [label] : [],
      sendAck: !!(
        settings.sendAcknowledgement &&
        settings.allowedSenders.length &&
        isAllowedSender(fromAddress, settings.allowedSenders) &&
        appended.length
      ),
      ackText: ack.text,
      ackHtml: ack.html,
    };
  });
}
// @exports buildAckEmail, groupByMessage

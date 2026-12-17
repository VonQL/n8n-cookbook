// @include record.js
function checkDuplicates(records, ledgerRows) {
  const id = (r) => String(r['Row ID'] ?? '').trim();
  const rows = ledgerRows.filter(id),
    seen = new Set(rows.map(id)),
    prior = rows.filter(
      (r) =>
        !['duplicate', 'rejected'].includes(
          String(r.Status).trim().toLowerCase(),
        ),
    );
  // Merge outputs are grouped by extraction path, not arrival time.
  const received = (r) => r._receivedAt || r['Received At'] || '';
  const message = (r) => String(r._messageId || r['Message ID'] || '');
  const attachment = (r) => {
    const key = r._attachmentKey;
    if (key === 'body') return Number.MAX_SAFE_INTEGER;
    if (key === 'none') return Infinity;
    return Number(key ?? 0);
  };
  const ordered = [...records].sort((a, b) => {
    const left = received(a),
      right = received(b);
    if (left !== right)
      return !left ? 1 : !right ? -1 : left.localeCompare(right);
    return (
      message(a).localeCompare(message(b)) || attachment(a) - attachment(b)
    );
  });
  return ordered.map((record) => {
    const r = {
      ...record,
      _flags: [...(record._flags ?? [])],
      _action: 'append',
    };
    if (seen.has(id(r))) return { ...r, _action: 'skip' };
    seen.add(id(r));
    const key = r['Receipt Key'];
    if (key) {
      const [vendor, num, date, total] = key.split('|');
      for (const row of prior) {
        const [v, n, d, t] = String(row['Receipt Key'] ?? '').split('|');
        if (v !== vendor || d !== date || t !== total) continue;
        const exact = num && num === n;
        if (!exact && !(vendor && date && total)) continue;
        const info = [
          row['Submitted By'] && 'from ' + row['Submitted By'],
          String(row['Processed At'] ?? '').slice(0, 10),
        ]
          .filter(Boolean)
          .join(', ');
        const message = exact
          ? 'Same receipt already logged as ' +
            id(row) +
            (info ? ' (' + info + ')' : '')
          : 'Possibly the same receipt as ' + id(row);
        r._flags.push({
          code: exact ? 'duplicate' : 'possible_duplicate',
          blocking: true,
          message,
        });
        r.Status =
          exact || r.Status === 'duplicate' ? 'duplicate' : 'needs_review';
        r['Review Reasons'] = r._flags
          .filter((f) => f.blocking)
          .map((f) => f.message)
          .join('; ');
        break;
      }
      prior.push(r);
    }
    return r;
  });
}
// @exports checkDuplicates

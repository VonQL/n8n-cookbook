// @include util.js
// @include dates.js
// @include money.js
// @include categories.js
function normalizeLedgerRows(rows) {
  return rows
    .filter(
      (r) => r && typeof r === 'object' && String(r['Row ID'] ?? '').trim(),
    )
    .map((r) => {
      const get = (k) => String(r[k] ?? '').trim();
      const status = get('Status').toLowerCase().replace(/[ -]+/g, '_'),
        receiptDate = parseDate(r['Receipt Date']),
        receivedDate = parseDate(get('Received At').slice(0, 10)),
        cat = categoryByCode(r.Category) || categoryByCode('OTHER');
      return {
        rowId: get('Row ID'),
        status: ['approved', 'auto_approved', 'duplicate', 'rejected'].includes(
          status,
        )
          ? status
          : 'needs_review',
        receiptDate,
        receivedDate,
        processedDate: parseDate(get('Processed At').slice(0, 10)),
        periodDate: receiptDate ?? receivedDate,
        vendor: get('Vendor'),
        category: cat.code,
        categoryName: cat.name,
        amountPhpCents: toCents(r['Amount (PHP)']),
        inputVatCents: toCents(r['Input VAT']),
        netCents: toCents(r['Net of VAT']),
        submittedBy: get('Submitted By'),
        reviewReasons: get('Review Reasons'),
      };
    });
}
function buildDigest(
  rows,
  {
    asOf,
    budgetsCents = {},
    minutesPerReceipt = 4,
    hourlyCostPhp = 250,
    outlierMultiple = 3,
  },
) {
  const start = monthStart(asOf),
    last = addDays(start, -1);
  const label = (d) =>
    new Date(d).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const month = {
      start,
      end: asOf,
      daysElapsed: daysBetween(start, asOf) + 1,
      daysInMonth: daysInMonth(start),
      label: label(start),
    },
    week = { start: addDays(asOf, -6), end: asOf },
    prevMonth = { start: monthStart(last), end: last, label: label(last) };
  const all = rows.some((r) => r?.rowId)
    ? rows.filter((r) => r?.rowId)
    : normalizeLedgerRows(rows);
  const counted = all.filter((r) =>
    ['approved', 'auto_approved'].includes(r.status),
  );
  const period = (p) =>
    counted.filter((r) => r.periodDate >= p.start && r.periodDate <= p.end);
  const sum = (list, key = 'amountPhpCents') =>
    list.reduce((n, r) => n + (r[key] ?? 0), 0);
  const total = (list) => ({
    count: list.length,
    amountCents: sum(list),
    inputVatCents: sum(list, 'inputVatCents'),
    netCents: sum(list, 'netCents'),
  });
  const current = period(month),
    previous = period(prevMonth),
    totals = {
      mtd: total(current),
      week: total(period(week)),
      prevMonth: total(previous),
    };
  const byCategory = CATEGORIES.map(({ code, name, glAccount }) => {
    const match = (r) => r.category === code,
      items = current.filter(match),
      mtdCents = sum(items),
      budgetCents = budgetsCents[code] || null,
      projectedCents = Math.round(
        (mtdCents / month.daysElapsed) * month.daysInMonth,
      );
    return {
      code,
      name,
      glAccount,
      mtdCents,
      count: items.length,
      budgetCents,
      budgetUsedPct: budgetCents
        ? round1((mtdCents / budgetCents) * 100)
        : null,
      projectedCents,
      overBudget: !!budgetCents && mtdCents > budgetCents,
      projectedOver: !!budgetCents && projectedCents > budgetCents,
      prevMonthCents: sum(previous.filter(match)),
    };
  })
    .filter((c) => c.mtdCents > 0 || c.prevMonthCents > 0)
    .sort((a, b) => b.mtdCents - a.mtdCents || a.code.localeCompare(b.code));
  const vendors = new Map(),
    desc = (a, b) => b.amountCents - a.amountCents;
  for (const r of current) {
    const vendor = r.vendor || 'Unknown vendor',
      key = vendor.toLowerCase();
    const v = vendors.get(key) ?? { vendor, amountCents: 0, count: 0 };
    v.amountCents += r.amountPhpCents ?? 0;
    v.count++;
    vendors.set(key, v);
  }
  const topVendors = [...vendors.values()]
    .sort((a, b) => desc(a, b) || a.vendor.localeCompare(b.vendor))
    .slice(0, 5);
  const pending = all.filter((r) => r.status === 'needs_review'),
    dates = pending
      .map((r) => r.processedDate ?? r.receivedDate)
      .filter(Boolean)
      .sort();
  const reviewQueue = {
    count: pending.length,
    amountCents: sum(pending),
    oldestDays: dates.length ? daysBetween(dates[0], asOf) : null,
  };
  const processed = all.filter(
      (r) => r.processedDate >= start && r.processedDate <= asOf,
    ),
    processedMtd = processed.length,
    autoApproved = processed.filter((r) => r.status === 'auto_approved').length,
    hoursSaved = round1((processedMtd * minutesPerReceipt) / 60);
  const automation = {
    processedMtd,
    autoApproved,
    autoApprovedPct: processedMtd
      ? round1((autoApproved / processedMtd) * 100)
      : 0,
    hoursSaved,
    laborSavedCents: multiplyCents(toCents(hourlyCostPhp), hoursSaved),
  };
  const anomalies = processed
    .filter((r) => r.status === 'duplicate')
    .map((r) => ({
      type: 'duplicate',
      rowId: r.rowId,
      vendor: r.vendor,
      amountCents: r.amountPhpCents,
      detail: r.reviewReasons || 'Duplicate receipt',
    }))
    .sort(desc);
  const history = period({ start: addDays(asOf, -90), end: asOf }),
    outliers = [];
  for (const r of current) {
    const amounts = history
      .filter(
        (x) => x !== r && x.category === r.category && x.amountPhpCents != null,
      )
      .map((x) => x.amountPhpCents)
      .sort((a, b) => a - b);
    if (amounts.length < 5) continue;
    const middle = amounts.length / 2,
      twiceMedian =
        amounts[Math.floor(middle)] + amounts[Math.ceil(middle) - 1];
    if (2 * r.amountPhpCents > outlierMultiple * twiceMedian)
      outliers.push({
        type: 'outlier',
        rowId: r.rowId,
        vendor: r.vendor,
        amountCents: r.amountPhpCents,
        detail:
          'More than ' +
          outlierMultiple +
          ' times the ' +
          r.categoryName +
          ' median',
      });
  }
  anomalies.push(...outliers.sort(desc));
  for (const c of byCategory.filter((c) => c.overBudget))
    anomalies.push({
      type: 'over_budget',
      rowId: '',
      vendor: '',
      amountCents: c.mtdCents,
      detail:
        c.name +
        ' is at ' +
        c.budgetUsedPct +
        '% of its ' +
        formatPhp(c.budgetCents) +
        ' monthly budget',
    });
  return {
    asOf,
    month,
    week,
    prevMonth,
    totals,
    byCategory,
    topVendors,
    reviewQueue,
    anomalies,
    automation,
  };
}
function renderDigestEmail(metrics, { companyName, commentaryBullets = [] }) {
  const {
    asOf,
    totals: { mtd },
    byCategory,
    topVendors,
    reviewQueue: q,
    anomalies,
    automation: a,
  } = metrics;
  const subject =
    'Expense digest · ' +
    companyName +
    ' · ' +
    formatPhp(mtd.amountCents) +
    ' month-to-date (as of ' +
    asOf +
    ')';
  const esc = escapeHtml;
  const bullets = commentaryBullets.slice(0, 5);
  const title = companyName + ' · ' + asOf;
  const textLines = [title];
  const layout =
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">';
  let html =
    '<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:auto;font:14px/1.5 Arial,sans-serif;color:#193847;border-collapse:collapse">';
  function row(content, style = '') {
    html += '<tr><td style="' + style + '">' + content + '</td></tr>';
  }
  function heading(label) {
    textLines.push('', label);
    row(
      esc(label),
      'padding:22px 0 6px;font-size:16px;font-weight:bold;color:#125c59',
    );
  }
  function section(label, lines) {
    if (!lines.length) return;
    heading(label);
    for (const line of lines) {
      textLines.push(line);
      row(esc(line), 'padding:6px 0;border-bottom:1px solid #e2e9ec');
    }
  }
  row(
    esc(title),
    'background:#163949;color:white;padding:14px;font-size:17px;font-weight:bold',
  );
  const tiles = [
    ['MTD spend', formatPhp(mtd.amountCents)],
    ['Input VAT', formatPhp(mtd.inputVatCents)],
    ['Receipts counted', mtd.count],
    ['Pending review', q.count],
  ];
  row(
    layout +
      '<tr>' +
      tiles
        .map(([label, value]) => {
          textLines.push(label + '  ' + value);
          return (
            '<td width="25%" valign="top" style="background:#edf6f5;border-right:2px solid white;padding:12px 6px;font-size:11px;color:#45636a">' +
            esc(label) +
            '<br><strong style="font-size:18px;color:#133e45">' +
            esc(value) +
            '</strong></td>'
          );
        })
        .join('') +
      '</tr></table>',
  );
  section(
    'What stands out',
    bullets.map((line) => '• ' + line),
  );
  heading('Spend by category');
  const headers = [
    'Category',
    'MTD',
    'Last month',
    'Budget',
    '% used',
    'Projected',
  ];
  textLines.push(headers.join(' | '));
  function cells(values, category) {
    const tag = category ? 'td' : 'th';
    if (category) textLines.push(values.join(' | '));
    return values
      .map((value, i) => {
        const warning =
          category &&
          ((i === 4 && category.overBudget) ||
            (i === 5 && category.projectedOver && !category.overBudget));
        const color = warning
          ? category.overBudget
            ? '#a42a26'
            : '#985000'
          : '#193847';
        const style =
          'text-align:' +
          (i ? 'right' : 'left') +
          ';padding:8px 4px;border-bottom:1px solid #dbe4e7;vertical-align:top;color:' +
          color +
          (warning ? ';font-weight:bold' : '');
        let bar = '';
        if (i === 4 && category?.budgetUsedPct != null) {
          const width = Math.max(0, Math.min(100, category.budgetUsedPct));
          bar =
            '<div style="height:4px;margin-top:4px;background:#dce6e8"><div style="height:4px;width:' +
            esc(width) +
            '%;background:' +
            (category.overBudget ? '#b33432' : '#168277') +
            '"></div></div>';
        }
        return (
          '<' +
          tag +
          ' style="' +
          style +
          '">' +
          esc(value) +
          bar +
          '</' +
          tag +
          '>'
        );
      })
      .join('');
  }
  let table =
    '<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:12px"><tr style="background:#edf2f5">' +
    cells(headers) +
    '</tr>';
  for (const c of byCategory) {
    const used = c.budgetUsedPct == null ? '—' : c.budgetUsedPct + '%';
    const values = [
      c.name,
      formatPhp(c.mtdCents),
      formatPhp(c.prevMonthCents),
      formatPhp(c.budgetCents),
      used + (c.overBudget ? ' over budget' : ''),
      formatPhp(c.projectedCents) +
        (c.projectedOver && !c.overBudget ? ' on track to exceed' : ''),
    ];
    table +=
      '<tr style="background:' +
      (c.overBudget ? '#fff0ef' : '#ffffff') +
      '">' +
      cells(values, c) +
      '</tr>';
  }
  row(table + '</table>');
  section(
    'Top vendors',
    topVendors.length
      ? topVendors.map(
          (v) =>
            v.vendor + ' · ' + formatPhp(v.amountCents) + ' (' + v.count + ')',
        )
      : ['No spending recorded'],
  );
  const days = q.oldestDays;
  const age =
    days == null
      ? ''
      : ' · oldest: ' +
        (days === 0 ? 'today' : days + (days === 1 ? ' day' : ' days'));
  section('Review queue', [
    q.count + ' pending · ' + formatPhp(q.amountCents) + age,
  ]);
  const labels = {
    duplicate: 'Duplicate',
    outlier: 'Unusually large',
    over_budget: 'Over budget',
  };
  section(
    'Anomalies',
    anomalies.map((x) =>
      [labels[x.type], x.rowId, x.vendor, formatPhp(x.amountCents), x.detail]
        .filter(Boolean)
        .join(' · '),
    ),
  );
  section('Automation', [
    a.processedMtd +
      ' processed · ' +
      a.autoApproved +
      ' auto-approved (' +
      a.autoApprovedPct +
      '%)',
    a.hoursSaved +
      ' hours saved · ' +
      formatPhp(a.laborSavedCents) +
      ' labor value',
  ]);
  const footer =
    'Generated by the ' +
    companyName +
    ' expense automation · numbers computed from the Ledger sheet' +
    (bullets.length ? '; commentary by Claude' : '');
  textLines.push('', footer);
  row(esc(footer), 'padding:18px 0;color:#627781;font-size:11px');
  return { subject, html: html + '</table>', text: textLines.join('\n') };
}
// @exports normalizeLedgerRows, buildDigest, renderDigestEmail

// @include util.js
// @include dates.js
function parseFileSize(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const a = String(v)
    .trim()
    .match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kmg]i?b|b|bytes)?$/i);
  if (!a) return null;
  const u = (a[2] || 'b').toLowerCase();
  return Math.round(
    Number(a[1].replaceAll(',', '')) *
      (u.includes('i') ? 1024 : 1000) **
        Math.max(0, 'b k m g'.split(' ').indexOf(u[0])),
  );
}
function classifyAttachment(
  { fileName = '', mimeType = '', fileSize },
  settings,
) {
  const name = String(fileName ?? '')
      .trim()
      .toLowerCase(),
    ext = name.match(/\.([^.]+)$/)?.[1] || '',
    size = parseFileSize(fileSize);
  let mime = String(mimeType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!mime || mime === 'application/octet-stream')
    mime =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'eml'
          ? 'message/rfc822'
          : /^(jpg|jpeg|jpe|png|webp|gif|bmp|tif|tiff|heic|heif)$/.test(ext)
            ? 'image/' + ext
            : '';
  const mediaType = mime
    .replace(/^image\/(jpg|jpe|pjpeg)$/, 'image/jpeg')
    .replace(/^image\/tif$/, 'image/tiff');
  const result = (kind, reason = '', flagCode = '') => ({
    kind,
    mediaType,
    flagCode,
    reason,
  });
  if (
    name === 'winmail.dat' ||
    /^(ics|vcf|p7s|p7m|asc|sig)$/.test(ext) ||
    /^(text\/(calendar|x-vcard|vcard)|application\/(pkcs7|pgp)-signature)$/.test(
      mime,
    )
  )
    return result('ignore');
  if (
    mime.startsWith('image/') &&
    size != null &&
    size < settings.minImageBytes
  )
    return result('ignore', 'small inline image (logo or signature)');
  if (
    mediaType === 'application/pdf' ||
    /^image\/(jpeg|png|webp|gif|bmp|tiff)$/.test(mediaType)
  ) {
    if (size > settings.maxOcrBytes)
      return result(
        'unsupported',
        'file too large (' +
          (size / 1e6).toFixed(1) +
          ' MB; limit ' +
          (settings.maxOcrBytes / 1e6).toFixed(1) +
          ' MB)',
        'file_too_large',
      );
    return result(mediaType === 'application/pdf' ? 'pdf' : 'image');
  }
  return result(
    'unsupported',
    /^image\/hei[cf]/.test(mime)
      ? 'HEIC photo: please resend as JPG (iPhone: Settings > Camera > Formats > Most Compatible)'
      : mime === 'message/rfc822'
        ? 'please forward the email inline'
        : 'unsupported file type (' + (ext ? '.' + ext : 'unknown') + ')',
    'unsupported_file',
  );
}
function parseSender(from) {
  const obj = from?.value?.[0],
    s = String(from?.text ?? (typeof from === 'string' ? from : '')).trim(),
    m = s.match(/^(.*?)<([^>]+)>/);
  return {
    address: String(obj?.address ?? m?.[2] ?? s)
      .trim()
      .toLowerCase(),
    name: String(obj?.name ?? m?.[1] ?? '')
      .trim()
      .replace(/^"|"$/g, '')
      .trim(),
  };
}
function isAllowedSender(address, allowed) {
  const a = String(address).trim().toLowerCase(),
    [local, domain, ...rest] = a.split('@');
  return (
    !allowed.length ||
    Boolean(
      local &&
      domain &&
      !rest.length &&
      allowed.some((v) => {
        const x = v.toLowerCase();
        return x.includes('@')
          ? x === a
          : x === domain || domain.endsWith('.' + x);
      }),
    )
  );
}
function parseSubmissionTags(subject = '', bodyText = '') {
  const s = subject + ' ' + bodyText.slice(0, 500),
    yes = /#(reimburse|reimbursable|personal)\b/i.test(s),
    no = /#(company|companycard|corpcard)\b/i.test(s),
    id = s
      .match(/#(?:project|proj|prj)[-_:]?([a-z0-9-]+)/i)?.[1]
      .replace(/^-+/, '');
  return {
    reimbursable: yes === no ? null : yes,
    projectCode: id ? 'PRJ-' + id.toUpperCase() : null,
    note: subject
      .replace(/#\S+/g, '')
      .replace(/^(?:\s*(?:re|fwd?)\s*:)+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200),
  };
}
function htmlToText(html) {
  if (typeof html !== 'string') return '';
  // Consume each tag once. An unterminated tag leaves a literal text tail.
  const parts = [];
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf('<', cursor);
    const end = start < 0 ? -1 : html.indexOf('>', start + 1);
    if (end < 0) {
      parts.push(html.slice(cursor));
      break;
    }
    parts.push(html.slice(cursor, start));
    const tag = html.slice(start + 1, end);
    cursor = end + 1;
    const block = /^(script|style|head)\b/i.exec(tag);
    if (block) {
      const closing = new RegExp('</' + block[1] + '>', 'ig');
      closing.lastIndex = cursor;
      if (!closing.test(html)) break;
      cursor = closing.lastIndex;
    } else if (/^br\b|^\/(?:p|div|tr|li|h[1-6])$/i.test(tag)) {
      parts.push('\n');
    } else if (/^\/t[dh]$/i.test(tag)) {
      parts.push(' ');
    }
  }
  return normalizeText(
    parts
      .join('')
      .replace(/&(nbsp|amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (all, k) => {
        k = k.toLowerCase();
        if (k[0] !== '#')
          return {
            nbsp: ' ',
            amp: '&',
            lt: '<',
            gt: '>',
            quot: '"',
            apos: "'",
          }[k];
        const n = Number(k.slice(1).replace(/^x/, '0x'));
        return n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }),
  );
}
function looksLikeEmailReceipt(subject, text) {
  return (
    /\b(receipt|invoice|order total|amount paid|total paid|payment received|resibo)\b/i.test(
      subject + ' ' + text,
    ) &&
    /(?:₱|\bphp|\bp)\s?\d[\d,]*(?:\.\d{2})?|\btotal\b[\s\S]{0,30}\d[\d,]*\.\d{2}/i.test(
      text,
    )
  );
}
function splitEmail(email, attachments, settings) {
  const { address: fromAddress, name: fromName } = parseSender(email.from);
  if (!isAllowedSender(fromAddress, settings.allowedSenders)) return [];
  const body = email.text?.trim() || htmlToText(email.html),
    subject = email.subject?.trim() || '',
    messageId = String(email.id ?? '').trim();
  function descriptor(attachmentKey, kind) {
    return {
      route: 'review',
      kind,
      binaryKey: null,
      attachmentKey,
      rowId: 'R-' + fnv1a32(messageId + '#' + attachmentKey),
      messageId,
      threadId: String(email.threadId ?? '').trim(),
      fromAddress,
      fromName,
      subject,
      receivedAt: zonedDateTime(email.date, settings.timezone),
      submission: parseSubmissionTags(subject, body),
      fileName: '',
      mediaType: '',
      fileBytes: null,
      flagCode: '',
      reason: '',
      bodyText: '',
    };
  }
  const out = [];
  attachments.forEach((a, i) => {
    const c = classifyAttachment(a, settings);
    if (c.kind !== 'ignore')
      out.push({
        ...descriptor(
          a.key.match(/^attachment_(\d+)$/)?.[1] ?? String(i),
          c.kind,
        ),
        ...c,
        route: c.kind === 'unsupported' ? 'review' : 'file',
        binaryKey: a.key,
        fileName: a.fileName?.trim() || '',
        fileBytes: parseFileSize(a.fileSize),
      });
  });
  if (!out.some((x) => x.route === 'file')) {
    if (looksLikeEmailReceipt(subject, body))
      out.push({
        ...descriptor('body', 'email_body'),
        route: 'text',
        bodyText: body.slice(0, settings.maxTextChars),
      });
    else if (!out.length)
      out.push({
        ...descriptor('none', 'none'),
        flagCode: 'no_receipt_found',
        reason: 'no receipt attachment or e-receipt found in the email',
      });
  }
  return out;
}
// @exports parseFileSize, classifyAttachment, parseSender, isAllowedSender, parseSubmissionTags, htmlToText, looksLikeEmailReceipt, splitEmail

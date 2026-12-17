const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('settings.js', 'plan.js');
const pdf = { kind: 'pdf', mediaType: 'application/pdf', fileBase64: 'YWJj' },
  image = { ...pdf, kind: 'image', mediaType: 'image/jpeg' },
  bmp = { ...image, mediaType: 'image/bmp' },
  text = 'a'.repeat(40);
for (const ocrEngine of ['gcp_vision', 'claude_vision'])
  test(ocrEngine, () => {
    const s = l.readIntakeSettings({
      spreadsheetId: 's',
      ocrEngine,
      maxVisionBytes: 3,
    });
    const google = ocrEngine === 'gcp_vision';
    for (const [item, want] of [
      [{ kind: 'email_body', bodyText: text }, 'email_body'],
      [{ kind: 'email_body' }, 'no_receipt_found'],
      [{ kind: 'pdf' }, 'unreadable_file'],
      [{ kind: 'image', pdfError: 'bad' }, 'unreadable_file'],
      [{ ...pdf, pdfText: text }, 'pdf_text'],
      [pdf, 'claude_pdf'],
      [{ ...pdf, pdfError: 'bad', pdfText: text }, 'claude_pdf'],
      [image, 'claude_vision'],
      [bmp, 'unsupported_file'],
      [{ ...image, fileBytes: 4 }, 'file_too_large'],
      [{ ...pdf, fileBytes: 5 }, 'file_too_large'],
      [{}, 'unsupported_file'],
      [{ flagCode: 'custom' }, 'custom'],
    ]) {
      const r = l.planExtraction(item, s);
      if (google && item.fileBase64 && want !== 'pdf_text') {
        a.equal(r.next, 'ocr');
        a.ok(r.visionRequest);
      } else {
        a.equal(r.flagCode || r.extractionPath, want);
        a.equal(r.next, r.flagCode ? 'review' : 'ai');
      }
    }
    for (const item of [pdf, image, bmp, { ...pdf, fileBytes: 4 }]) {
      a.equal(
        l.afterOcr(item, { ok: true, text }, s).extractionPath,
        'gcp_vision',
      );
      for (const result of [
        { ok: true, text: 'x' },
        { ok: false, error: 'quota' },
      ]) {
        const r = l.afterOcr(item, result, s);
        if (item === bmp || item.fileBytes) {
          a.equal(r.flagCode, 'unreadable_file');
          a.equal(r.reason, result.error || 'no readable text');
        } else {
          a.equal(
            r.extractionPath,
            item === pdf ? 'claude_pdf' : 'claude_vision',
          );
          a.ok(r.ocrNote.includes(result.error || 'little text'));
        }
      }
    }
  });

// @include vision.js
// @include claude.js
function decision(fields) {
  return {
    next: 'review',
    extractionPath: 'none',
    flagCode: '',
    reason: '',
    ocrNote: '',
    visionRequest: null,
    claudeRequest: null,
    ...fields,
  };
}
function aiPlan(item, s, extractionPath, text, ocrNote = '') {
  const { subject, fromName, submission, kind, mediaType, fileBase64 } = item;
  return decision({
    next: 'ai',
    extractionPath,
    ocrNote,
    claudeRequest: buildExtractionRequest(
      {
        mode: text ? 'text' : kind,
        text,
        base64: fileBase64,
        mediaType,
        context: { subject, fromName, note: submission?.note },
      },
      s,
    ),
  });
}
function filePlan(item, s, ocr) {
  const { kind, mediaType, fileBase64: b } = item;
  const bytes =
    item.fileBytes ??
    Math.floor((b?.length || 0) * 0.75) - (b?.match(/=+$/)?.[0].length || 0);
  const pdf = kind === 'pdf',
    large = bytes > s.maxVisionBytes;
  if (b && !large && (pdf || readableImage(mediaType)))
    return aiPlan(
      item,
      s,
      pdf ? 'claude_pdf' : 'claude_vision',
      null,
      ocr
        ? (ocr.ok
            ? 'OCR found little text'
            : 'OCR failed (' + ocr.error + ')') +
            '; read by Claude vision instead'
        : '',
    );
  if (ocr)
    return decision({
      flagCode: 'unreadable_file',
      reason: ocr.error || 'no readable text',
    });
  return decision(
    large
      ? {
          flagCode: 'file_too_large',
          reason: 'file too large for Claude vision',
        }
      : {
          flagCode: 'unsupported_file',
          reason: 'unsupported file type ' + mediaType,
        },
  );
}
function planExtraction(item, s) {
  const { kind, fileBase64, mediaType, pdfError } = item;
  if (kind === 'email_body') {
    const text = normalizeText(item.bodyText);
    return text.length >= s.minOcrChars
      ? aiPlan(item, s, kind, text)
      : decision({
          flagCode: 'no_receipt_found',
          reason: 'too little receipt text',
        });
  }
  if (!['image', 'pdf'].includes(kind))
    return decision({
      flagCode: item.flagCode || 'unsupported_file',
      reason: item.reason || 'unsupported file type',
    });
  if (!fileBase64?.trim())
    return decision({
      flagCode: 'unreadable_file',
      reason: pdfError || 'could not read the attachment',
    });
  const text = normalizeText(item.pdfText);
  if (kind === 'pdf' && !pdfError && text.length >= s.minOcrChars)
    return aiPlan(item, s, 'pdf_text', text);
  return s.ocrEngine === 'gcp_vision'
    ? decision({
        next: 'ocr',
        extractionPath: 'gcp_vision',
        visionRequest: buildVisionRequest({ base64: fileBase64, mediaType }),
      })
    : filePlan(item, s);
}
function afterOcr(item, result, s) {
  const text = normalizeText(result.text);
  return result.ok && text.length >= s.minOcrChars
    ? aiPlan(item, s, 'gcp_vision', text)
    : filePlan(item, s, result);
}
// @exports planExtraction, afterOcr

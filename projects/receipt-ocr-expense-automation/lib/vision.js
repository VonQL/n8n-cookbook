// @include util.js
function buildVisionRequest({ base64: content, mediaType: mimeType }) {
  if (!content?.trim()) throw Error('missing base64');
  const file = ['application/pdf', 'image/tiff'].includes(mimeType);
  const features = [{ type: 'DOCUMENT_TEXT_DETECTION' }];
  return {
    url:
      'https://vision.googleapis.com/v1/' +
      (file ? 'files' : 'images') +
      ':annotate',
    body: {
      requests: [
        file
          ? {
              inputConfig: { content, mimeType },
              features,
              pages: [1, 2, 3, 4, 5],
            }
          : {
              image: { content },
              features,
              imageContext: { languageHints: ['en', 'fil'] },
            },
      ],
    },
  };
}
function layoutTextFromAnnotation(fullTextAnnotation) {
  const pages = fullTextAnnotation?.pages;
  if (!Array.isArray(pages) || !pages.length) return '';
  const output = [];
  for (const page of pages) {
    // Avoid mixing coordinate axes on rotated scans. For multi-page annotations
    // Vision supplies one text fallback, so fall back as a unit if necessary.
    if (
      !page ||
      Number(page.orientation ?? page.property?.orientation ?? 0) !== 0
    )
      return '';
    const words = [];
    let vertical = 0,
      breakInfo = false;
    for (const block of page.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const word of paragraph.words ?? []) {
          const symbols = word.symbols ?? [];
          const text = symbols
            .map((symbol) => symbol.text)
            .join('')
            .trim();
          if (!text) continue;
          const box = word.boundingBox;
          const points = box?.vertices?.length
            ? box.vertices
            : box?.normalizedVertices;
          // Missing coordinates mean zero. Missing boxes would silently drop text.
          if (!points?.length) return '';
          const xs = points.map((v) => v.x ?? 0),
            ys = points.map((v) => v.y ?? 0);
          const left = Math.min(...xs),
            right = Math.max(...xs);
          const top = Math.min(...ys),
            bottom = Math.max(...ys);
          const height = bottom - top;
          if (!(height > 0 && right > left)) return '';
          if (symbols.length > 2 && height > right - left) vertical++;
          // Vision splits "TL-1008" into words with no detected break between them.
          const brk = symbols.at(-1)?.property?.detectedBreak;
          if (brk) breakInfo = true;
          words.push({ text, left, right, height, cy: (top + bottom) / 2, glued: !brk });
        }
      }
    }
    // A majority of tall multi-symbol words suggests sideways text.
    if (!words.length || vertical > words.length / 2) return '';
    const heights = words.map((w) => w.height).sort((a, b) => a - b);
    const middle = Math.floor(heights.length / 2);
    const median =
      (heights[middle] + heights[Math.floor((heights.length - 1) / 2)]) / 2;
    const lines = [];
    let line;
    for (const word of words.sort((a, b) => a.cy - b.cy)) {
      if (!line || Math.abs(word.cy - line.cy) > median / 2) {
        line = { cy: word.cy, words: [] };
        lines.push(line);
      }
      line.words.push(word);
      line.cy += (word.cy - line.cy) / line.words.length;
    }
    for (const line of lines) {
      line.words.sort((a, b) => a.left - b.left);
      output.push(
        line.words
          .map((word, i) => {
            if (!i) return word.text;
            const prev = line.words[i - 1],
              gap = word.left - prev.right;
            if (breakInfo && prev.glued && gap <= median / 2) return word.text;
            return (gap > 2 * median ? '    ' : ' ') + word.text;
          })
          .join(''),
      );
    }
  }
  return output.join('\n');
}
function parseVisionResponse(resp) {
  const fail = (error) => ({ ok: false, text: '', pages: 0, error });
  if (!resp || typeof resp !== 'object') return fail('empty OCR response');
  const first = resp.responses?.[0],
    err = first?.error ?? resp.error;
  if (err)
    return fail(
      first?.error || typeof err.code === 'number'
        ? 'Google Vision error ' + err.code + ': ' + err.message
        : (err.message ?? String(err)),
    );
  const pages = first?.responses ?? [first];
  return {
    ok: true,
    text: normalizeText(
      pages
        .map(
          (p) =>
            layoutTextFromAnnotation(p?.fullTextAnnotation) ||
            p?.fullTextAnnotation?.text ||
            p?.textAnnotations?.[0]?.description,
        )
        .map(normalizeText)
        .filter(Boolean)
        .join('\n'),
    ),
    pages: pages.length,
    error: '',
  };
}
// @exports buildVisionRequest, layoutTextFromAnnotation, parseVisionResponse

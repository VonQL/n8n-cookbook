const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('vision.js');
test('requests', () => {
  a.throws(() => l.buildVisionRequest({}));
  for (const mediaType of ['application/pdf', 'image/tiff', 'image/png']) {
    const {
      url,
      body: {
        requests: [r],
      },
    } = l.buildVisionRequest({ mediaType, base64: 'abc' });
    a.equal(r.features[0].type, 'DOCUMENT_TEXT_DETECTION');
    if (mediaType === 'image/png') {
      a.match(url, /images:annotate/);
      a.equal(r.image.content, 'abc');
      a.deepEqual(r.imageContext.languageHints, ['en', 'fil']);
    } else {
      a.match(url, /files:annotate/);
      a.deepEqual(r.inputConfig, { content: 'abc', mimeType: mediaType });
      a.deepEqual(r.pages, [1, 2, 3, 4, 5]);
    }
  }
});
test('OCR responses', () => {
  const error = { code: 403, message: 'quota' },
    msg = 'Google Vision error 403: quota';
  for (const [input, want] of [
    [null, 'empty OCR response'],
    [{ error }, msg],
    [{ error: 'bad' }, 'bad'],
    [{ error: { message: 'bad' } }, 'bad'],
    [{ responses: [{ error }] }, msg],
  ])
    a.deepEqual(l.parseVisionResponse(input), {
      ok: false,
      error: want,
      text: '',
      pages: 0,
    });
  const full = { fullTextAnnotation: { text: ' hello ' } },
    short = { textAnnotations: [{ description: 'hi' }] };
  for (const [x, text, pages] of [
    [full, 'hello', 1],
    [short, 'hi', 1],
    [{}, '', 1],
    [{ responses: [full, {}, short] }, 'hello\nhi', 3],
  ])
    a.deepEqual(l.parseVisionResponse({ responses: [x] }), {
      ok: true,
      text,
      pages,
      error: '',
    });
});

function bill(normalized = false, skew = 0) {
  const key = normalized ? 'normalizedVertices' : 'vertices';
  const scale = normalized ? 0.005 : 1;
  const point = (x, y) => ({
    ...(x ? { x: x * scale } : {}),
    ...(y ? { y: y * scale } : {}),
  });
  function word(text, x, y, width) {
    return {
      symbols: [...text].map((text) => ({ text })),
      boundingBox: {
        [key]: [
          point(x, y),
          point(x + width, y),
          point(x + width, y + 10),
          point(x, y + 10),
        ],
      },
    };
  }
  const words = [
    word('VAT-exempt', 0, 0, 55),
    word('sales', 60, skew / 2, 25),
    word('TOTAL', 0, 20, 30),
    word('PHP', 35, 20, 20),
    word('700.00', 120, skew, 40),
    word('700.00', 120, 20 + skew, 40),
  ];
  return {
    text: 'VAT-exempt sales\nTOTAL PHP\n700.00\n700.00',
    pages: [{ blocks: [{ paragraphs: [{ words }] }] }],
  };
}
const expectedBill = 'VAT-exempt sales 700.00\nTOTAL PHP 700.00';
for (const normalized of [false, true])
  test(
    'rebuild columns with omitted zero coordinates: ' +
      (normalized ? 'normalized' : 'pixels'),
    () => {
      const annotation = bill(normalized);
      a.equal(
        l.layoutTextFromAnnotation(annotation),
        'VAT-exempt sales    700.00\nTOTAL PHP    700.00',
      );
      a.equal(
        l.parseVisionResponse({
          responses: [{ fullTextAnnotation: annotation }],
        }).text,
        expectedBill,
      );
    },
  );
test('mild skew stays on one printed line', () => {
  a.equal(
    l.normalizeText(l.layoutTextFromAnnotation(bill(false, 2.8))),
    expectedBill,
  );
});
test('missing geometry and rotated pages use original text', () => {
  const sideways = bill(),
    rotated = bill();
  rotated.pages[0].orientation = 90;
  for (const word of sideways.pages[0].blocks[0].paragraphs[0].words) {
    for (const v of word.boundingBox.vertices) [v.x, v.y] = [v.y, v.x];
  }
  for (const fullTextAnnotation of [
    sideways,
    rotated,
    { text: 'plain', pages: [{}] },
  ]) {
    a.equal(l.layoutTextFromAnnotation(fullTextAnnotation), '');
    a.equal(
      l.parseVisionResponse({ responses: [{ fullTextAnnotation }] }).text,
      fullTextAnnotation.text,
    );
  }
});
test('files:annotate mixes layout and text fallback page by page', () => {
  const responses = [
    bill(true),
    { text: 'Page two', pages: [{}] },
    bill(true, 2),
  ].map((fullTextAnnotation) => ({ fullTextAnnotation }));
  const result = l.parseVisionResponse({ responses: [{ responses }] });
  a.equal(result.pages, 3);
  a.equal(result.text, [expectedBill, 'Page two', expectedBill].join('\n'));
  const { pages } = bill();
  a.equal(
    l.normalizeText(
      l.layoutTextFromAnnotation({ pages: [...pages, ...pages] }),
    ),
    [expectedBill, expectedBill].join('\n'),
  );
});

test('layout keeps hyphenated tokens together when Vision reports no break', () => {
  const word = (text, left, brk) => ({
    boundingBox: { vertices: [{ x: left, y: 10 }, { x: left + text.length * 8, y: 10 }, { x: left + text.length * 8, y: 30 }, { x: left, y: 30 }] },
    symbols: [...text].map((t, i, a) => ({ text: t, ...(i === a.length - 1 && brk ? { property: { detectedBreak: { type: brk } } } : {}) })),
  });
  const page = { blocks: [{ paragraphs: [{ words: [word('No.', 0, 'SPACE'), word('TL', 40, null), word('-', 56, null), word('1008', 64, 'EOL_SURE_SPACE')] }] }] };
  a.equal(l.layoutTextFromAnnotation({ pages: [page] }), "No. TL-1008");
});

const fs = require('node:fs'),
  path = require('node:path');
const { scoreExtraction } = require('./eval-score');
const lib = require('./bundle').loadLib('settings.js', 'plan.js');
const settings = lib.readIntakeSettings({ spreadsheetId: 'offline' });
const arg = (key, def) =>
  process.argv.includes(key)
    ? process.argv[process.argv.indexOf(key) + 1]
    : def;
const mode = arg('--mode', 'text'),
  samples = require('../samples/receipts.json').slice(
    0,
    Number(arg('--limit', 12)),
  );
const file = (id, ext) =>
  path.join(__dirname, '../samples/receipts', id + '.' + ext);
function stop(msg) {
  console.error(msg);
  process.exit(2);
}
if (!process.env.ANTHROPIC_API_KEY)
  stop('Set ANTHROPIC_API_KEY to run the evaluation.');
if (!['text', 'pdf', 'ocr', 'vision'].includes(mode))
  stop('Choose text, pdf, ocr or vision.');
if (mode === 'ocr' && !process.env.GOOGLE_VISION_API_KEY)
  stop('Set GOOGLE_VISION_API_KEY to run OCR.');
if (
  ['ocr', 'vision'].includes(mode) &&
  samples.some((s) => s.route === 'file' && !fs.existsSync(file(s.id, 'png')))
)
  stop('Missing PNGs. Run npm run samples -- --png on macOS.');
async function post(url, body, headers) {
  return (
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  ).json();
}
async function main() {
  let correct = 0,
    totals = 0,
    cost = 0;
  for (const { id, route, expected } of samples) {
    let score = 0,
      usd = 0;
    try {
      const m = route === 'email_body' ? 'text' : mode;
      let input =
        m === 'text'
          ? { mode: m, text: fs.readFileSync(file(id, 'txt'), 'utf8') }
          : {
              mode: m === 'pdf' ? 'pdf' : 'image',
              base64: fs.readFileSync(
                file(id, m === 'pdf' ? 'pdf' : 'png'),
                'base64',
              ),
              mediaType: m === 'pdf' ? 'application/pdf' : 'image/png',
            };
      if (m === 'ocr') {
        const { url, body } = lib.buildVisionRequest(input);
        const result = lib.parseVisionResponse(
          await post(
            url +
              '?key=' +
              encodeURIComponent(process.env.GOOGLE_VISION_API_KEY),
            body,
            {},
          ),
        );
        input = { mode: 'text', text: result.text };
      }
      const response = lib.parseClaudeJson(
        await post(
          'https://api.anthropic.com/v1/messages',
          lib.buildExtractionRequest(input, settings),
          {
            'anthropic-version': lib.ANTHROPIC_VERSION,
            'x-api-key': process.env.ANTHROPIC_API_KEY,
          },
        ),
      );
      usd = lib.estimateCostUsd(response.usage, settings.model);
      if (!response.ok) throw Error();
      const result = scoreExtraction(
        expected,
        lib.normalizeExtraction(response.data),
      );
      score = result.correct;
      totals += Number(result.fields.totalCents);
    } catch {
      console.error(id + ' extraction failed');
    }
    correct += score;
    cost += usd;
    console.log(id, score + '/8', 'USD', usd.toFixed(6));
  }
  console.log(
    'Field accuracy',
    ((100 * correct) / (samples.length * 8 || 1)).toFixed(1) + '%',
    'Totals correct',
    totals + '/' + samples.length,
    'Total cost USD',
    cost.toFixed(6),
  );
}
main();

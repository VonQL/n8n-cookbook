const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process');
function pdf(lines) {
  const height = 60 + 11 * lines.length;
  const escape = (s) =>
    s
      .replaceAll('₱', 'P')
      .replace(/[^\x00-\xff]/gu, '?')
      .replace(/[\\()]/g, '\\$&');
  const stream = [
    'BT',
    '/F1 9 Tf',
    '11 TL',
    '15 ' + (height - 30) + ' Td',
    ...lines.map((s) => '(' + escape(s) + ') Tj T*'),
    'ET',
    '',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 260 ' +
      height +
      '] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ];
  let data = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n';
    data += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  });
  return Buffer.from(
    data +
      xref +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      data.length +
      '\n%%EOF\n',
    'latin1',
  );
}
if (require.main === module) {
  const png = process.argv.includes('--png'),
    dir = path.join(__dirname, '../samples/receipts');
  fs.mkdirSync(dir, { recursive: true });
  if (png && process.platform !== 'darwin')
    console.log('--png needs macOS sips; skipped');
  for (const { id, route, lines } of require('../samples/receipts.json')) {
    const base = path.join(dir, id);
    function write(ext, data) {
      fs.writeFileSync(base + ext, data);
      console.log(id + ext);
    }
    write('.txt', lines.join('\n') + '\n');
    if (route === 'file') {
      write('.pdf', pdf(lines));
      if (png && process.platform === 'darwin') {
        execFileSync('sips', [
          '-s',
          'format',
          'png',
          base + '.pdf',
          '--out',
          base + '.png',
        ]);
        console.log(id + '.png');
      }
    }
  }
}
module.exports = { pdf };

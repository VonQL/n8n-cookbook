const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('util.js');
const { bundle, parseGlue } = require('../scripts/bundle'),
  fs = require('node:fs');
test('depth first once and stripped', () => {
  const src = bundle(['ack.js', 'intake.js']);
  a.ok(
    src.indexOf('lib/util') < src.indexOf('lib/intake') &&
      src.indexOf('lib/intake') < src.indexOf('lib/ack'),
  );
  a.equal(src.split('lib/intake').length, 2);
  a.doesNotMatch(src, /@include|@exports/);
  a.equal(l.fnv1a32(''), '811c9dc5');
  a.equal(l.fnv1a32('a'), 'e40c292c');
  a.deepEqual(
    parseGlue('// n8n Code node: Foo\n// @include util.js\nreturn 2'),
    { nodeName: 'Foo', includes: ['util.js'], body: 'return 2' },
  );
});
test('cycle and missing', () => {
  a.throws(() => bundle(['missing.js']), /missing.js/);
  const libDir = fs.mkdtempSync('test/cycle-');
  try {
    for (const [x, y] of [
      ['a', 'b'],
      ['b', 'a'],
    ])
      fs.writeFileSync(libDir + '/' + x + '.js', '// @include ' + y + '.js');
    a.throws(() => bundle(['a.js'], { libDir }), /include cycle.*a.js.*b.js/);
  } finally {
    fs.rmSync(libDir, { recursive: true });
  }
});

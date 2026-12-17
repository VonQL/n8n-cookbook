const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('categories.js');
test('precedence', () => {
  for (const [vendorName, aiCategory, text, code, source] of [
    ['PetroLuz', 'other', 'meal', 'FUEL', 'vendor_rule'],
    ['', ' meals-client ', 'diesel', 'MEALS_CLIENT', 'ai'],
    ['', 'OTHER', 'diesel toll', 'FUEL', 'keyword'],
    ['', 'bad', 'roomy', 'OTHER', 'fallback'],
  ])
    a.deepEqual(l.resolveCategory({ vendorName, aiCategory, text }), {
      code,
      source,
    });
  a.equal(l.categoryByCode(' Fuel ').code, 'FUEL');
  a.equal(l.CATEGORIES.length, 15);
});

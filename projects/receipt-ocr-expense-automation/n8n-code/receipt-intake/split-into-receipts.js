// n8n Code node: Split Into Receipts
// @include settings.js
// @include intake.js
const settings = readIntakeSettings($('Settings').first().json);
const emails = $('New Receipt Email').all();
return $input.all().flatMap((item, i) => {
  const binary = Object.keys(item.binary ?? {}).length
    ? item.binary
    : (emails[i]?.binary ?? {});
  const files = Object.keys(binary)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((key) => ({ ...binary[key], key }));
  return splitEmail(item.json, files, settings).map((json) => ({
    json,
    ...(json.route === 'file'
      ? { binary: { data: binary[json.binaryKey] } }
      : {}),
    pairedItem: { item: i },
  }));
});

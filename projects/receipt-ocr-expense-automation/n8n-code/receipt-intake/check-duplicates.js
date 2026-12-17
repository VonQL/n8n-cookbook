// n8n Code node: Check Duplicates
// @include settings.js
// @include dedupe.js
const settings = readIntakeSettings($('Settings').first().json);
return checkDuplicates(
  $('Build Record')
    .all()
    .map((i) => i.json),
  $input.all().map((i) => i.json),
).map((json) => ({ json }));

// n8n Code node: Summarize by Email
// @include settings.js
// @include ack.js
const settings = readIntakeSettings($('Settings').first().json);
return groupByMessage(
  $('Check Duplicates')
    .all()
    .map((i) => i.json),
  settings,
).map((json) => ({ json }));

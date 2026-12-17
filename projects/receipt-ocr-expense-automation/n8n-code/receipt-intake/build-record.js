// n8n Code node: Build Record
// @include settings.js
// @include record.js
const settings = readIntakeSettings($('Settings').first().json);
return { json: buildRecord($json, settings, new Date().toISOString()) };

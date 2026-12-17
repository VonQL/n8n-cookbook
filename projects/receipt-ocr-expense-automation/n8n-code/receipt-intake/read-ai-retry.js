// n8n Code node: Read AI Retry
// @include settings.js
// @include claude.js
const settings = readIntakeSettings($('Settings').first().json);
const previous = $('Wait Before Retry').item.json;
return { json: readClaudeAttempt(previous, $json, settings.model, 2) };

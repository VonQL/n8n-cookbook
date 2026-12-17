// n8n Code node: Read AI Retry 2
// @include settings.js
// @include claude.js
const settings = readIntakeSettings($('Settings').first().json);
const previous = $('Wait Before Second Retry').item.json;
return { json: readClaudeAttempt(previous, $json, settings.model, 3) };

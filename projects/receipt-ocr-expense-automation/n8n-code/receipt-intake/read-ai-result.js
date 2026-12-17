// n8n Code node: Read AI Result
// @include settings.js
// @include claude.js
const settings = readIntakeSettings($('Settings').first().json);
const previous = $('Ready for AI').item.json;
return { json: readClaudeAttempt(previous, $json, settings.model, 1) };

// n8n Code node: Read OCR Result
// @include settings.js
// @include plan.js
const settings = readIntakeSettings($('Settings').first().json);
const item = $('Plan Extraction').item.json;
return {
  json: { ...item, ...afterOcr(item, parseVisionResponse($json), settings) },
};

// n8n Code node: Plan Extraction
// @include settings.js
// @include plan.js
const settings = readIntakeSettings($('Settings').first().json);
const descriptor = $('Split Into Receipts').item.json;
const fileBase64 =
  $json.fileBase64 ??
  (descriptor.route === 'file'
    ? $('Attach Base64').item.json.fileBase64
    : undefined);
const item = { ...descriptor, fileBase64 };
return {
  json: {
    ...item,
    ...planExtraction(
      {
        ...item,
        pdfText: $json.text,
        pdfError: $json.error?.message ?? $json.error,
      },
      settings,
    ),
  },
};

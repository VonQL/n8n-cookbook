// n8n Code node: Render Digest
// @include settings.js
// @include digest.js
// @include claude.js
const settings = readDigestSettings($('Digest Settings').first().json);
const metrics = $('Compute Metrics').first().json.metrics;
const bullets = parseClaudeJson($input.all().find((i) => i.json.content)?.json)
  .data?.bullets;
const commentaryBullets = Array.isArray(bullets)
  ? bullets.filter((b) => typeof b === 'string')
  : [];
return [
  {
    json: {
      to: settings.recipients.join(','),
      ...renderDigestEmail(metrics, { ...settings, commentaryBullets }),
    },
  },
];

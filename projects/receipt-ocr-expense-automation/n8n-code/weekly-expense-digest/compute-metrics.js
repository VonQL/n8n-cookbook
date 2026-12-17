// n8n Code node: Compute Metrics
// @include settings.js
// @include digest.js
// @include claude.js
const settings = readDigestSettings($('Digest Settings').first().json);
const asOf = zonedDate(new Date(), settings.timezone);
const metrics = buildDigest(
  normalizeLedgerRows($input.all().map((i) => i.json)),
  { ...settings, asOf },
);
return [
  {
    json: {
      metrics,
      commentaryRequest: buildCommentaryRequest(metrics, settings),
      wantCommentary: settings.aiCommentary && metrics.totals.mtd.count > 0,
    },
  },
];

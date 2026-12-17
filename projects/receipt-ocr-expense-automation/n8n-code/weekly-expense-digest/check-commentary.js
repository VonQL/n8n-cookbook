// n8n Code node: Check Commentary
// @include claude.js
const retryable = isRetryableClaudeFailure($json);
return {
  json: retryable
    ? {
        retryable,
        commentaryRequest: $('Compute Metrics').first().json.commentaryRequest,
      }
    : { ...$json, retryable },
};

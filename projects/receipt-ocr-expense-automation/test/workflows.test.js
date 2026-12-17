const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const { execFileSync } = require('node:child_process');
test('validator and sync', () => {
  for (const args of [
    ['scripts/sync-code.js', '--check'],
    ['scripts/validate-workflows.js'],
  ])
    execFileSync(process.execPath, args);
});
for (const slug of ['receipt-intake', 'weekly-expense-digest']) {
  const workflow = require('../workflows/' + slug + '.json');
  for (const n of workflow.nodes.filter((n) => n.type.endsWith('.code')))
    test(n.name, () => {
      const src = n.parameters.jsCode;
      const [lib, glue] = src.split('// ---- glue ----');
      for (const [, fn] of glue.matchAll(/(?<![.\w$])([a-zA-Z_]\w*)\s*\(/g)) {
        if (!['Date', 'if', 'return'].includes(fn))
          a.ok(lib.includes('function ' + fn + '('), fn);
      }
      const data = {
        spreadsheetId: 'x',
        recipients: 'x@y',
        id: 'a',
        kind: 'none',
        route: 'review',
        flagCode: 'no_receipt_found',
      };
      const item = { json: data },
        all = () => [item],
        input = { all, first: () => item, item };
      const run = new Function('$', '$input', '$json', src);
      if (n.name === 'Render Digest')
        data.metrics = loadLib('digest.js').buildDigest([], {
          asOf: '2026-12-01',
        });
      a.ok(run(() => input, input, data));
    });
}
test('scanned PDF survives extraction error, OCR quota and a retried run', () => {
  const nodes = require('../workflows/receipt-intake.json').nodes;
  const state = {
    Settings: { spreadsheetId: 's', allowedSenders: 'office.ph' },
    'Split Into Receipts': {
      rowId: 'R-test',
      messageId: 'msg',
      fromAddress: 'alice@office.ph',
      kind: 'pdf',
      route: 'file',
      mediaType: 'application/pdf',
    },
    'Attach Base64': { fileBase64: 'YWJj' },
  };
  function items(json) {
    const item = { json };
    return { item, first: () => item, all: () => [item] };
  }
  function run(name, json) {
    const src = nodes.find((n) => n.name === name).parameters.jsCode;
    const output = new Function('$', '$input', '$json', src)(
      (k) => items(state[k]),
      items(json),
      json,
    );
    return (state[name] = (Array.isArray(output) ? output[0] : output).json);
  }
  const plan = run('Plan Extraction', { error: 'PDF parser failed' });
  a.equal(plan.visionRequest.body.requests[0].inputConfig.content, 'YWJj');
  const ai = run('Read OCR Result', { error: 'quota' });
  a.equal(ai.extractionPath, 'claude_pdf');
  state['Ready for AI'] = ai;
  const read = run('Read AI Result', {
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          is_receipt: true,
          vendor_name: '=PetroLuz',
          total: 1120,
          seller_vat_status: 'Vat_Registered',
          confidence: 1,
        }),
      },
    ],
  });
  a.ok(!('fileBase64' in read));
  const row = run('Build Record', read);
  a.equal(row.Vendor, '=PetroLuz');
  a.equal(row['Input VAT'], 120);
  a.match(row.Notes, /quota/);
  a.equal(run('Check Duplicates', {})._action, 'append');
  a.equal(run('Summarize by Email', {}).sendAck, true);
  a.equal(run('Check Duplicates', row)._action, 'skip');
  a.equal(run('Summarize by Email', {}).sendAck, false);
});
test('README estimates normal OCR as Claude text and prices the fallback separately', () => {
  const doc = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../README.md'),
    'utf8',
  );
  a.ok(doc.includes('520 × $0.0004 ≈ $0.21'));
  a.ok(
    doc.includes(
      'under $0.35 even if every photo needed the Claude vision fallback',
    ),
  );
  a.doesNotMatch(doc, /208 vision reads/);
});

const intake = require('../workflows/receipt-intake.json');
const nodeNamed = (name) => intake.nodes.find((n) => n.name === name);
test('two bounded retries use separate append inputs', () => {
  const initial = nodeNamed('Claude Extract'),
    retry = nodeNamed('Claude Retry');
  for (const node of [initial, retry, nodeNamed('Claude Retry 2')]) {
    a.equal(node.type, 'n8n-nodes-base.httpRequest');
    a.equal(node.onError, 'continueRegularOutput');
    for (const k of ['retryOnFail', 'maxTries', 'waitBetweenTries'])
      a.ok(!(k in node));
    a.equal(node.parameters.options.timeout, 30000);
  }
  const expected = structuredClone(initial.parameters);
  expected.options.batching.batch = { batchSize: 5, batchInterval: 2000 };
  a.deepEqual(retry.parameters, expected);
  a.deepEqual(nodeNamed('Claude Retry 2').parameters, expected);
  a.deepEqual(nodeNamed('Wait Before Second Retry').parameters, {
    resume: 'timeInterval',
    amount: 15,
    unit: 'seconds',
  });
  a.equal(
    nodeNamed('Retry AI Again?').parameters.conditions.conditions[0].leftValue,
    '={{ $json.retryable }}',
  );
  const branch = nodeNamed('Retry AI?');
  a.equal(branch.type, 'n8n-nodes-base.if');
  const [condition] = branch.parameters.conditions.conditions;
  a.equal(condition.leftValue, '={{ $json.retryable }}');
  a.equal(condition.operator.operation, 'true');
  a.equal(nodeNamed('Wait Before Retry').type, 'n8n-nodes-base.wait');
  a.deepEqual(nodeNamed('Wait Before Retry').parameters, {
    resume: 'timeInterval',
    amount: 5,
    unit: 'seconds',
  });
  a.deepEqual(nodeNamed('To Ledger').parameters, {
    mode: 'append',
    numberInputs: 6,
  });
  const edge = (node, index = 0) => [{ node, type: 'main', index }];
  for (const [name, ...outputs] of [
    ['Claude Extract', edge('Read AI Result')],
    ['Read AI Result', edge('Retry AI?')],
    ['Retry AI?', edge('Wait Before Retry'), edge('To Ledger', 3)],
    ['Wait Before Retry', edge('Claude Retry')],
    ['Claude Retry', edge('Read AI Retry')],
    ['Read AI Retry', edge('Retry AI Again?')],
    ['Retry AI Again?', edge('Wait Before Second Retry'), edge('To Ledger', 4)],
    ['Wait Before Second Retry', edge('Claude Retry 2')],
    ['Claude Retry 2', edge('Read AI Retry 2')],
    ['Read AI Retry 2', edge('To Ledger', 5)],
  ])
    a.deepEqual(intake.connections[name].main, outputs);
  const inputs = Object.values(intake.connections)
    .flatMap((c) => c.main.flat())
    .filter((e) => e.node === 'To Ledger');
  a.deepEqual(inputs.map((e) => e.index).sort(), [0, 1, 2, 3, 4, 5]);
});
test('mixed poll retries only transient items, preserving pairing and all costs', () => {
  function run(name, json, paired) {
    const code = nodeNamed(name).parameters;
    a.equal(code.mode, 'runOnceForEachItem');
    const lookup = (k) =>
      k === 'Settings'
        ? { first: () => ({ json: { spreadsheetId: 's' } }) }
        : { item: { json: paired[k] } };
    return new Function('$', '$json', code.jsCode)(lookup, json).json;
  }
  const success = {
    content: [{ type: 'text', text: '{"vendor_name":"Cafe"}' }],
    usage: { input_tokens: 100, output_tokens: 20 },
  };
  const failure = {
    error: 'The connection was aborted, perhaps the server is offline',
    usage: { input_tokens: 50, output_tokens: 10 },
  };
  const first = [
    success,
    failure,
    { error: { httpCode: 401, message: 'unauthorized' } },
    failure,
  ].map((resp, i) =>
    run('Read AI Result', resp, {
      'Ready for AI': {
        rowId: 'r' + i,
        claudeRequest: { model: 'test', id: i },
        fileBase64: 'file',
        visionRequest: {},
        extractionPath: 'pdf_text',
      },
    }),
  );
  a.deepEqual(
    first.map((r) => r.retryable),
    [false, true, false, true],
  );
  for (const item of first) {
    a.equal('claudeRequest' in item, item.retryable);
    a.ok(!('fileBase64' in item || 'visionRequest' in item));
  }
  const second = (i, response) =>
    run('Read AI Retry', response, { 'Wait Before Retry': first[i] });
  a.ok(first.every((item) => item.aiAttempts === 1));
  const recovered = second(1, success);
  a.equal(recovered.aiAttempts, 2);
  a.equal(recovered.aiCostUsd, 0.00003);
  a.equal(recovered.rowId, 'r1');
  a.equal(recovered.retryable, false);
  a.ok(!('claudeRequest' in recovered));
  a.match(
    run('Build Record', recovered, {}).Notes,
    /read by AI after 2 attempts/,
  );
  const denied = second(3, { error: { httpCode: 403, message: 'denied' } });
  a.equal(denied.retryable, false);
  a.ok(!('claudeRequest' in denied));
  a.equal(
    run('Build Record', denied, {})['Review Reasons'],
    'extraction failed after 2 attempts: denied',
  );
  a.equal(
    run('Build Record', first[2], {})['Review Reasons'],
    'extraction failed: unauthorized',
  );
  const again = second(3, failure);
  a.equal(again.retryable, true);
  a.deepEqual(again.claudeRequest, first[3].claudeRequest);
  const third = (response) =>
    run('Read AI Retry 2', response, { 'Wait Before Second Retry': again });
  const failed = third(failure),
    read = third(success);
  for (const item of [failed, read]) {
    a.equal(item.aiAttempts, 3);
    a.equal(item.rowId, 'r3');
    a.equal(item.extractionPath, 'pdf_text');
    a.equal(item.retryable, false);
    a.ok(!('claudeRequest' in item || 'aiUsage' in item));
  }
  a.equal(read.aiCostUsd, 0.00004);
  a.equal(read.extraction.data.vendor_name, 'Cafe');
  a.equal(failed.aiCostUsd, 0.00003);
  const record = run('Build Record', failed, {});
  a.equal(record.Status, 'needs_review');
  a.equal(
    record['Review Reasons'],
    'extraction failed after 3 attempts: ' + failure.error,
  );
  a.doesNotMatch(record.Notes, /read by AI/);
});

const digest = require('../workflows/weekly-expense-digest.json');
const digestNode = (name) => digest.nodes.find((n) => n.name === name);
test('commentary branches each reach the single render merge once', () => {
  const write = digestNode('Write Commentary'),
    retry = digestNode('Write Commentary Retry');
  a.deepEqual(retry.parameters, write.parameters);
  for (const node of [write, retry]) {
    a.equal(node.parameters.options.timeout, 30000);
    a.equal(node.onError, 'continueRegularOutput');
    for (const prop of ['retryOnFail', 'maxTries', 'waitBetweenTries'])
      a.ok(!(prop in node));
  }
  a.deepEqual(digestNode('Wait Before Commentary Retry').parameters, {
    resume: 'timeInterval',
    unit: 'seconds',
    amount: 10,
  });
  a.equal(
    digestNode('Retry Commentary?').parameters.conditions.conditions[0]
      .leftValue,
    '={{ $json.retryable }}',
  );
  a.equal(digestNode('Ready to Render').parameters.numberInputs, 3);
  const edge = (node, index = 0) => [{ node, index, type: 'main' }];
  for (const [name, ...main] of [
    ['Want Commentary?', edge(write.name), edge('Ready to Render', 1)],
    [write.name, edge('Check Commentary')],
    ['Check Commentary', edge('Retry Commentary?')],
    [
      'Retry Commentary?',
      edge('Wait Before Commentary Retry'),
      edge('Ready to Render'),
    ],
    ['Wait Before Commentary Retry', edge(retry.name)],
    [retry.name, edge('Ready to Render', 2)],
    ['Ready to Render', edge('Render Digest')],
    ['Render Digest', edge('Send Digest')],
  ])
    a.deepEqual(digest.connections[name].main, main);
});
test('optional commentary survives transient, permanent and exhausted failures', () => {
  const metrics = loadLib('digest.js').buildDigest([], { asOf: '2026-12-01' });
  const commentaryRequest = { model: 'test' };
  const lookup = (name) => ({
    first: () => ({
      json:
        name === 'Compute Metrics'
          ? { metrics, commentaryRequest }
          : { spreadsheetId: 's', recipients: 'a@b' },
    }),
  });
  const check = new Function(
    '$',
    '$json',
    digestNode('Check Commentary').parameters.jsCode,
  );
  const render = new Function(
    '$',
    '$input',
    digestNode('Render Digest').parameters.jsCode,
  );
  const good = {
      content: [{ type: 'text', text: '{"bullets":["Finance note"]}' }],
    },
    bad = { error: 'ETIMEDOUT' };
  for (const [response, retry, expected] of [
    [good, null, true],
    [bad, good, true],
    [bad, bad, false],
    [{ error: 'HTTP 401' }, null, false],
    [{ stop_reason: 'refusal' }, null, false],
  ]) {
    const { json } = check(lookup, response);
    a.equal(json.retryable, !!retry);
    if (retry) a.deepEqual(json.commentaryRequest, commentaryRequest);
    const result = render(lookup, { all: () => [{ json: retry ?? json }] });
    a.equal(result.length, 1);
    a.equal(result[0].json.html.includes('Finance note'), expected);
  }
});

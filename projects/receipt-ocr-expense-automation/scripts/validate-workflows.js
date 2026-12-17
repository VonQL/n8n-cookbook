const fs = require('node:fs'),
  path = require('node:path'),
  { sync } = require('./sync-code');
const versions = {
  gmailTrigger: 1.4,
  gmail: 2.2,
  httpRequest: 4.5,
  code: 2,
  googleSheets: 4.7,
  switch: 3.2,
  merge: 3.2,
  extractFromFile: 1.2,
  set: 3.5,
  if: 2.4,
  wait: 1.3,
  scheduleTrigger: 1.4,
  stickyNote: 1,
};
const secrets = [
  new RegExp('sk-' + 'ant-[A-Za-z0-9_-]{10,}'),
  /AIza[0-9A-Za-z_-]{30,}/,
  /ya29\.[0-9A-Za-z_-]+/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /"(apiKey|api_key|password|token|secret)"\s*:\s*"[^"={][^"]*"/,
];
for (const slug of ['receipt-intake', 'weekly-expense-digest']) {
  const file = 'workflows/' + slug + '.json';
  function report(msg) {
    console.error(file + ' ' + msg);
    process.exitCode = 1;
  }
  try {
    const raw = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    for (const re of secrets) if (re.test(raw)) report('potential secret');
    const w = JSON.parse(raw),
      { nodes, connections } = w;
    if (
      !Array.isArray(nodes) ||
      !connections ||
      typeof connections !== 'object' ||
      Array.isArray(connections)
    )
      throw Error('invalid nodes or connections');
    if (w.settings?.executionOrder !== 'v1') report('invalid execution order');
    const names = new Set(),
      ids = new Set(),
      reachable = new Set();
    for (const n of nodes) {
      if (!n.id || !n.name || ids.has(n.id) || names.has(n.name))
        report('missing or duplicate id/name ' + n.name);
      names.add(n.name);
      ids.add(n.id);
      const kind = n.type.replace(/^n8n-nodes-base\./, '');
      if (
        kind === n.type ||
        !Object.hasOwn(versions, kind) ||
        versions[kind] !== n.typeVersion
      )
        report('invalid type/version ' + n.name);
      if ('credentials' in n) report('credentials on ' + n.name);
      if (kind === 'code' && /require\s*\(|\$env/.test(n.parameters.jsCode))
        report('unsafe code ' + n.name);
      if (kind.endsWith('Trigger')) reachable.add(n.name);
    }
    const targets = (c) =>
      Object.values(c ?? {})
        .flat(2)
        .filter(Boolean)
        .map((t) => t.node);
    for (const [source, c] of Object.entries(connections))
      for (const name of [source, ...targets(c)])
        if (!names.has(name)) report('missing node ' + name);
    for (const name of reachable)
      for (const t of targets(connections[name])) reachable.add(t);
    for (const n of nodes)
      if (!reachable.has(n.name) && n.type !== 'n8n-nodes-base.stickyNote')
        report('unreachable ' + n.name);
    // A retry is a separate branch, never a loop or a second trigger of a node.
    const visited = new Set(),
      active = new Set(),
      incoming = new Map();
    function visit(name) {
      if (active.has(name)) return report('cycle at ' + name);
      if (visited.has(name)) return;
      active.add(name);
      for (const target of targets(connections[name])) visit(target);
      active.delete(name);
      visited.add(name);
    }
    for (const name of names) visit(name);
    for (const c of Object.values(connections)) {
      for (const edge of c.main.flat().filter(Boolean)) {
        if (!incoming.has(edge.node)) incoming.set(edge.node, []);
        incoming.get(edge.node).push(edge.index);
      }
    }
    for (const n of nodes) {
      const inputs = incoming.get(n.name) ?? [];
      if (n.type.endsWith('.merge')) {
        const count = n.parameters.numberInputs ?? 2;
        if (
          inputs.length !== count ||
          inputs.sort((a, b) => a - b).some((x, i) => x !== i)
        )
          report('invalid merge inputs ' + n.name);
      } else if (inputs.length > 1)
        report('multiple incoming paths without merge ' + n.name);
      if (
        n.parameters.url === 'https://api.anthropic.com/v1/messages' &&
        (n.parameters.options?.timeout !== 30000 ||
          n.onError !== 'continueRegularOutput' ||
          ['retryOnFail', 'maxTries', 'waitBetweenTries'].some((k) => k in n))
      )
        report('invalid Claude timeout or error handling ' + n.name);
    }
    sync(file, w, true).forEach(report);
  } catch (e) {
    report(e.message);
  }
}
if (!process.exitCode) console.log('OK: 2 workflows valid');

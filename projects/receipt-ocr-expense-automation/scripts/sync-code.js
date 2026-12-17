const fs = require('node:fs'),
  path = require('node:path');
const { parseGlue, buildNodeCode } = require('./bundle');
const root = path.join(__dirname, '..');
function sync(file, w, check) {
  const dir = 'n8n-code/' + path.basename(file, '.json') + '/';
  const sources = new Map(),
    errors = [];
  const nodes = w.nodes.filter((n) => n.type === 'n8n-nodes-base.code');
  for (const name of fs
    .readdirSync(path.join(root, dir))
    .filter((n) => n.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(root, dir, name), 'utf8'),
      { nodeName } = parseGlue(text);
    if (!nodes.some((n) => n.name === nodeName))
      errors.push('no Code node named "' + nodeName + '" in ' + file);
    sources.set(nodeName, buildNodeCode(text));
  }
  for (const n of nodes) {
    const code = sources.get(n.name);
    if (!code)
      errors.push(
        'Code node "' + n.name + '" in ' + file + ' has no source in ' + dir,
      );
    else if (check && code !== n.parameters.jsCode)
      errors.push('out of date: ' + file + ' → ' + n.name);
    else if (!check) n.parameters.jsCode = code;
  }
  return errors;
}
if (require.main === module) {
  const check = process.argv.includes('--check');
  for (const name of fs
    .readdirSync(path.join(root, 'workflows'))
    .filter((n) => n.endsWith('.json'))) {
    const file = 'workflows/' + name,
      p = path.join(root, file);
    try {
      const w = JSON.parse(fs.readFileSync(p, 'utf8')),
        errors = sync(file, w, check);
      if (errors.length) throw Error(errors.join('\n'));
      if (!check) fs.writeFileSync(p, JSON.stringify(w, null, 2) + '\n');
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  }
  if (check && !process.exitCode) console.log('All Code nodes are in sync.');
}
module.exports = { sync };

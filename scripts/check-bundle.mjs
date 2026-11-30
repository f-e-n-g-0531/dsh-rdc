import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { validateJsonSchemaValue } from '@deepseek-ai/dsh-tools';
import { apply } from '../index.mjs';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
for (const filename of ['cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json', 'replay/worker.py', 'replay/embedded.py', 'replay/scan.py', 'replay/trace.py', 'replay/remote.py']) {
  await access(new URL('../' + filename, import.meta.url));
}
let definition;
apply({ tools: { register(tool) { definition = tool; } } });
assert.equal(definition.name, 'rdc_diagnose');
assert.deepEqual(validateJsonSchemaValue(definition.parameters, { mode: 'status' }, ''), []);
console.log('DSH bundle resources and tool schema verified.');

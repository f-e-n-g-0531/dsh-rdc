import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const packageName = '@feng0531/dsh-rdc';
const clientExport = './panel/client.js';
const root = new URL('../', import.meta.url);
const panelDir = fileURLToPath(new URL('panel/', root));
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
assert.equal(manifest.name, packageName, 'Unexpected package name');
assert.equal(manifest.exports?.['./client'], clientExport, 'Invalid ./client export');
assert.equal(manifest.dsh?.client?.platform, 'web', 'The client entry must target DSH Web');

const source = await readFile(join(panelDir, 'client.source.js'), 'utf8');
let registered;
let loadCount = 0;
new Script(source, { filename: 'panel/client.source.js' }).runInNewContext({
  window: { __ModuleLoader__: { load(entry) { loadCount++; registered = entry; } } },
}, { timeout: 1000 });
assert.equal(loadCount, 1, 'Expected a single client loader registration');
assert.equal(registered?.id, manifest.name, 'Client loader ID must match the package name');
assert.equal(typeof registered?.factory, 'function', 'Missing client factory');
assert.ok(!source.includes('fetch('), 'Use the host Connection carrier');

if (process.platform === 'win32') {
  const windows = process.env.SystemRoot ?? 'C:/Windows';
  const csc = ['Framework64', 'Framework'].map(dir =>
    join(windows, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe')).find(existsSync);
  assert.ok(csc, 'Building the Windows picker requires the .NET Framework 4.x C# compiler');
  execFileSync(csc, [
    '/nologo', '/target:exe', '/optimize+', '/codepage:65001', '/reference:System.Windows.Forms.dll',
    `/out:${join(panelDir, 'rdc-file-picker.exe')}`, join(panelDir, 'scripts', 'Picker.cs'),
  ], { stdio: 'inherit', timeout: 120_000, windowsHide: true });
  console.log('Built panel/rdc-file-picker.exe.');
} else {
  console.log('Windows-only picker skipped.');
}

await writeFile(new URL(clientExport, root), '// Built from panel/client.source.js by npm run build.\n' + source);
console.log('Built panel/client.js; verified DSH loader ID and package export.');

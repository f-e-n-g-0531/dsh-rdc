import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const artifact = await realpath(process.argv[2]);
assert.match(artifact, /\.tgz$/i);
const tmp = await mkdtemp(join(tmpdir(), 'dsh-rdc-install-'));
const tmpIdentity = await realpath(tmp);
try {
  await writeFile(join(tmp, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  // Only a fixed command and a fixed filename reach the Windows command shell.
  const run = (exe, args, shell = false) => {
    const result = spawnSync(exe, args, { cwd: tmp, shell, stdio: 'inherit', windowsHide: true });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `${exe} exited unsuccessfully`);
  };
  const { copyFile } = await import('node:fs/promises');
  await copyFile(artifact, join(tmp, 'candidate.tgz'));
  const install = ['install', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', './candidate.tgz'];
  if (process.platform === 'win32') run('npm.cmd ' + install.join(' '), [], true);
  else run('npm', install);
  await writeFile(join(tmp, 'smoke.mjs'), [
    "import assert from 'node:assert/strict';",
    "import { readFile, access } from 'node:fs/promises';",
    "import { Context, Service } from '@deepseek-ai/cordis';",
    "import { ToolsService } from '@deepseek-ai/dsh-tools';",
    "import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';",
    "import * as rdc from '@feng0531/dsh-rdc';",
    "const dir = new URL('./node_modules/@feng0531/dsh-rdc/', import.meta.url);",
    "const pkg = JSON.parse(await readFile(new URL('package.json', dir), 'utf8'));",
    "const patch = await readFile(new URL(pkg.dsh.bundle.patch, dir), 'utf8');",
    "assert.equal(pkg.dsh.client.platform, 'web');",
    "for (const file of [pkg.exports['./client'], 'panel/host.mjs', 'panel/visual-replay.py']) await access(new URL(file, dir));",
    "if (process.platform === 'win32') await access(new URL('panel/rdc-file-picker.exe', dir));",
    "assert.ok(patch.includes(pkg.name));",
    "for (const file of ['locale/en.json', 'locale/zh.json', 'icon.svg', 'replay/worker.py', 'replay/embedded.py', 'replay/scan.py', 'replay/trace.py', 'replay/remote.py']) await access(new URL(file, dir));",
    "class PromptStub extends Service { constructor(ctx) { super(ctx, 'systemPrompt'); } tools() {} }",
    "const root = new Context();",
    "try {",
    "  await root.plugin(PromptStub);",
    "  await root.plugin(ToolsService);",
    "  root.tools.setRoot(new NativeToolRegistry());",
    "  await root.plugin(rdc, {});",
    "  const tool = root.tools.get('rdc_diagnose');",
    "  assert.equal(tool.name, 'rdc_diagnose');",
    "  const response = await tool.execute({ mode: 'status' }, { signal: new AbortController().signal });",
    "  assert.deepEqual(response.modes, ['pixel', 'draw', 'resource', 'frame', 'scan', 'trace']);",
    "  assert.equal(response.schemaVersion, 1);",
    "} finally { await root.fiber.dispose(); }",
    "console.log('Packed RDC bundle was installed and its tool ran in an isolated Cordis/DSH tool registry.');",
  ].join('\n'));
  run(process.execPath, ['smoke.mjs']);
} finally {
  assert.equal(await realpath(tmp), tmpIdentity, 'Temporary install directory changed identity');
  await rm(tmp, { recursive: true, force: true });
}

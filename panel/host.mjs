import schema from '@deepseek-ai/schemastery';
import * as backend from '../src/replay.mjs';
import { createReplayUi } from './replay-ui.mjs';
import { pickFile } from './native-picker.mjs';
import { runDiagnosis, projectLocalInputs } from './ai-diagnosis.mjs';
import { createDiagnosisHost } from './ai-host.mjs';
import { exportReplayVisual, inspectCaptureCallstacks } from './visual-replay.mjs';
import { inspectPdb } from './local-pdb.mjs';
import { inspectShaderCache } from './local-shader-cache.mjs';

const CHANNEL = '/dsh-rdc-panel';
export const Config = schema.object({
  qrenderdoc: schema.string().default('').role('secret').volatile(),
  pdb: schema.string().default('').role('secret').volatile(),
  shaderCache: schema.string().default('').role('secret').volatile(),
  pdbInventory: schema.string().default('').role('secret').volatile(),
  shaderCacheInventory: schema.string().default('').role('secret').volatile(),
});
export const panelServices = ['connection', 'webServer', 'profileContext', 'llm', 'agentDefaultModel'];

function fail(code, message) { throw Object.assign(new Error(message), { code }); }

export function mountPanel(ctx, config, entry) {
  async function saveSetting(key, value) {
    const editor = ctx.get('configEditor');
    if (!entry || !editor) fail('SAVE', 'Plugin settings cannot be saved in this DSH profile.');
    await editor.edit(entry, current => ({ ...current, [key]: value,
      ...(['pdb', 'shaderCache'].includes(key) ? { [`${key}Inventory`]: '' } : {}),
    }));
    if (config[key].get() !== value) fail('SAVE', 'DSH did not apply this plugin setting.');
  }
  const reply = createReplayUi({
    getPaths: () => ({ pdb: config.pdb.get(), shaderCache: config.shaderCache.get() }),
    savePath: saveSetting,
    readInventory: kind => config[`${kind}Inventory`].get(),
    saveInventory: (kind, value) => saveSetting(`${kind}Inventory`, value),
    // This local owner UI operation is independent of the agent tool.
    getBackend: () => backend,
    getSaved: () => config.qrenderdoc.get(),
    save: qrenderdoc => saveSetting('qrenderdoc', qrenderdoc),
    pick: pickFile,
    exportVisual: exportReplayVisual,
    async inspectLocalInputs({ paths, capture, qrenderdoc, signal }) {
      if (!paths.pdb && !paths.shaderCache) return undefined;
      const run = async (operation, fallback) => {
        try { return await operation(); } catch { signal.throwIfAborted(); return fallback; }
      };
      const [pdb, shaderCache, captureCallstacks] = await Promise.all([
        run(() => inspectPdb(paths.pdb, { signal }), { state: 'unavailable' }),
        run(() => inspectShaderCache(paths.shaderCache, { signal }), { state: 'unavailable' }),
        paths.pdb ? run(() => inspectCaptureCallstacks({ capture, qrenderdoc, signal }), 'unknown') : 'unknown',
      ]);
      signal.throwIfAborted();
      return projectLocalInputs({ pdb, shaderCache, captureCallstacks });
    },
    async diagnose(input) {
      const host = await createDiagnosisHost(ctx).createRecord();
      const { onStep, ...request } = input;
      const result = await runDiagnosis({ ...request, record: async step => { await host.record(step); onStep(step); },
        generate: (prompt, options) => host.generate(prompt, options.signal) });
      await host.saveConclusion(result.text);
      return { ...result, recordId: host.id };
    },
  });
  ctx.connection.rpc.handle(CHANNEL, async (action, payload, signal, peer) => {
    try {
      const host = new URL(ctx.webServer.getOrigin()).hostname;
      if (ctx.connection.allowsRemoteAuthorities || !(/^(127\.[0-9]+\.[0-9]+\.[0-9]+|\[::1\])$/.test(host))) {
        fail('LOCAL_ONLY', 'Use the local DSH interface on a loopback-only host.');
      }
      return { ok: true, value: await reply.dispatch(action, payload, signal, peer) };
    }
    catch (error) {
      return { ok: false, error: {
        code: typeof error?.code === 'string' ? error.code : 'RDC_ERROR',
        message: String(error?.message ?? 'RDC diagnostics failed.').slice(0, 1200), details: {},
      } };
    }
  });
  ctx.on('dispose', () => reply.dispose());
}

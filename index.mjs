import { defineTool } from '@deepseek-ai/dsh-tools';
import { collectEvidence, replayModes } from './src/replay.mjs';
import { diagnose, compareEvidence } from './src/diagnosis.mjs';

import { Config, mountPanel, panelServices } from './panel/host.mjs';

export { Config };
export const inject = ['tools'];

const selections = {
  eventId: { type: 'integer', description: 'Draw to inspect or focus on; use the capture-local event ID.' },
  throughEventId: { type: 'integer', description: 'Upper bound for pixel history; omit to also see later writes when targeting a resource.' },
  resourceId: { type: 'string', description: 'Capture-local resource ID, such as ResourceId::31.' },
  x: { type: 'integer' }, y: { type: 'integer' },
  mip: { type: 'integer' }, slice: { type: 'integer' }, sample: { type: 'integer' },
  vendor: { type: 'string', enum: ['AMD', 'NVIDIA', 'INTEL'], description: 'Requested replay GPU vendor; the report separately identifies the observed vendor.' },
};

const configStatus = () => ({
  schemaVersion: 1,
  modes: replayModes,
  replay: 'Configure qrenderdoc or a compatible RenderDoc Python module.',
  embeddedConfigured: Boolean(process.env.DSH_RDC_QRENDERDOC),
  remoteConfigured: Boolean(process.env.DSH_RDC_REMOTE_HOST && process.env.DSH_RDC_REMOTE_CAPTURE),
  pythonConfigured: Boolean(process.env.DSH_RDC_PYTHON),
  renderDocDirectoryConfigured: Boolean(process.env.DSH_RDC_RENDERDOC_DIR),
});

function humanReadable(result) {
  const raw = JSON.stringify(result, null, 2);
  if (raw.length <= 21000) return raw;
  const summary = { ...result };
  for (const key of ['report', 'baseline']) {
    if (!summary[key]) continue;
    const { evidence, ...metadata } = summary[key];
    summary[key] = { ...metadata, evidenceFields: Object.keys(evidence),
      ...(metadata.mode === "scan" ? { scan: { ...evidence.scan, targets: evidence.scan?.targets?.slice(0, 8),
        targetsPreview: true } } : {}),
      ...(metadata.mode === "frame" ? { actionCount: evidence.actionCount, nextActionOffset: evidence.nextActionOffset,
        actionNameFilter: evidence.actionNameFilter } : {}) };
  }
  const next = 'Narrow the query to a draw, pixel, or resource for detailed evidence.';
  const compact = JSON.stringify({ ...summary, evidenceOmitted: true, next });
  if (compact.length <= 21000) return compact;
  return JSON.stringify({ evidenceOmitted: true, next,
    findings: [...(result.diagnosis?.findings ?? []), ...(result.comparison?.findings ?? [])]
      .slice(0, 12).map(({ code, confidence, message }) => ({ code, confidence, message })) });
}

export function apply(ctx, config) {
  if (process.platform === 'win32' && config && typeof ctx.inject === 'function') {
    const entry = ctx.fiber.entry;
    ctx.inject(panelServices, function rdcPanel(scope) { mountPanel(scope, config, entry); });
  }
  ctx.tools.register(defineTool({
    name: 'rdc_diagnose',
    description: 'Inspect trusted RenderDoc captures: scan targets, trace shader steps, or inspect pixels, draws, resources and frame events.',
    timeoutMs: 160000,
    parameters: {
      mode: { type: 'string', enum: ['status', ...replayModes], required: true },
      capture: { type: 'string', description: 'Workspace-local .rdc path. Omit for status or remote.' },
      replayTarget: { type: 'string', enum: ['local', 'remote'], description: 'Remote opens only the operator-configured existing capture.' },
      maxEvents: { type: 'integer', description: 'Scan event cap (1–128).' },
      maxTargets: { type: 'integer', description: 'Scan target-subresource cap (1–128).' },
      primitive: { type: 'integer', description: 'Trace fragment primitive selector.' },
      ...selections,
      expectedResourceId: { type: 'string', description: 'Expected resource ID for the specified binding in this capture.' },
      expectedEventId: { type: 'integer', description: 'Expected event ID within this same capture.' },
      actionName: { type: 'string', description: 'Frame mode: find actions by case-insensitive name substring.' },
      actionOffset: { type: 'integer', description: 'Frame mode: skip this many matching actions to continue a page.' },
      binding: { oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: false, properties: {
        kind: { type: 'string', enum: ['colorTarget', 'depthTarget', 'readOnly', 'readWrite', 'constantBuffer'] },
        stage: { type: 'string' }, slot: { type: 'integer' }, arrayElement: { type: 'integer' },
      } }], description: 'Binding selector such as colorTarget:0; use a structured kind/stage/slot when ambiguous.' },
      baseline: { type: 'object', additionalProperties: false, properties: {
        capture: { type: 'string', description: 'Workspace-local baseline capture; omit for remote.' },
        replayTarget: { type: 'string', enum: ['local', 'remote'] },
        ...selections,
      }, description: 'Normal capture with its own event and resource IDs; use the same pixel/subresource to compare pixels.' },
    },
    output: { schema: { type: 'json' }, render: (_args, value) => [{ type: 'text', text: humanReadable(value) }] },
    async execute(args, exec) {
      if (args.mode === 'status') return configStatus();
      const policy = ctx.get("sandboxPolicy");
      const workspaceService = ctx.get("workingDirectory");
      if (!exec.agent || !policy || !workspaceService) throw new Error('RDC replay requires an active DSH workspace and file policy');
      const standing = await policy.resolve({ session: exec.agent.session });
      if (standing?.mode !== 'danger-full-access') {
        throw new Error('Native replay is unavailable in this DSH sandbox mode; no process was started. Use a trusted capture in a session explicitly configured for full access.');
      }
      const workspace = await workspaceService.ensure(exec.agent, exec.signal);
      const options = { workspace, signal: exec.signal };
      if (args.baseline && ['scan', 'trace'].includes(args.mode)) throw new Error('Use pixel or draw mode for baseline comparison');
      const report = await collectEvidence(args, options);
      const result = { report, diagnosis: ['scan', 'trace'].includes(args.mode)
        ? { findings: [], limitations: report.limitations } : diagnose(report, args) };
      if (args.baseline) {
        const baseline = await collectEvidence({ ...args.baseline, mode: args.mode }, options);
        result.baseline = baseline;
        result.comparison = compareEvidence(report, baseline);
      }
      return result;
    },
  }));
}

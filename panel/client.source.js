window.__ModuleLoader__.load({
  id: '@feng0531/dsh-rdc',
  factory(require) {
    const React = require('react');
    const { createElement: h, useEffect, useRef, useState } = React;
    const PANEL = '@feng0531/dsh-rdc:panel';
    const CHANNEL = '/dsh-rdc-panel';
    const labels = {
      en: {
        title: 'RDC diagnostics', back: 'Back to conversation', local: 'Capture files are read on this computer and are not uploaded.',
        setup: 'Prepare capture', locate: 'Find RenderDoc', renderDoc: 'RenderDoc executable', detecting: 'Looking for RenderDoc…',
        detected: 'Automatically detected', configured: 'Saved in this plugin’s settings', invalid: 'The saved executable is no longer available. Choose it again.',
        missing: 'RenderDoc was not found. Select qrenderdoc.exe from your installed copy.', chooseExe: 'Choose qrenderdoc.exe',
        choose: 'Choose .rdc', selection: 'Capture', noCapture: 'Choose a local .rdc file. Selecting it does not start replay.',
        aiStart: 'Start AI diagnosis', symptom: 'Symptom (optional)', aiBusy: 'AI is choosing evidence and diagnosing…', aiStop: 'Stop AI diagnosis', aiTitle: 'AI diagnosis result', aiNotice: 'Clicking sends your optional symptom and a concise evidence summary to the DSH default model, which may be external. Captures and local paths are not sent.', aiSteps: 'Evidence record',
        queryInput: 'Query input', replayOutput: 'Replay output', gpuInputs: 'Input resource bindings', gpuOutputs: 'Output bindings', readWrite: 'Read/write bindings', beforeWrite: 'Target before write', shadeValue: 'Shader output', afterWrite: 'Target after write', noValue: 'Not captured', rawEvidence: 'Replay data (JSON)', testsState: 'Result / rejection reasons', evidenceDone: 'Completed', evidenceFailed: 'Failed', evidenceCancelled: 'Cancelled', evidenceRunning: 'Running', partialIO: 'Only retained data is shown; the record may be incomplete.', inputPreview: 'Preview input texture', inputNote: 'Read-only bound texture in replay (mip 0), not the actual pixel sample.', inputLoading: 'Exporting texture locally…', inputUnavailable: 'No exportable input texture for this binding.',
        screenshot: 'Local replay screenshot', noShot: 'No verifiable replay screenshot is available.', preview: 'Reference: final replay image, not the location of the issue.', targetShot: 'Selected render target (replay, mip 0 preview)', where: 'Location', shader: 'Shader', wrong: 'Observed issue', unverified: 'Not localized / insufficient evidence', details: 'Diagnosis details', supported: 'AI finding with replay references', unknownShader: 'Shader not identified', possible: 'Unverified issue', changed: 'Capture changed. Choose it again.', blendOn: 'Blend: on', blendOff: 'Blend: off', finalShot: 'Final presented frame (local replay)', intermediate: 'Anomalous target preview (intermediate texture, not the final frame)', observedOnly: 'Observations only; no anomaly localized', observedFinding: 'Observed', replayScope: 'Actual replay', failedSteps: 'Incomplete evidence steps', otherGpu: 'Results on this device do not verify faults on other GPU vendors.', noAnomaly: 'No anomaly localized', failedResource: 'Resource usage query failed', timeoutEvidence: 'Replay timed out', failedEvidence: 'Replay query failed', checkedEvents: 'Checked events', coverageSteps: 'Evidence steps', measuredSignal: 'Observed signal', traceCaution: 'This is a shader debug trace, not display-pixel evidence.', terminalRepeated: 'Repeated request; no new evidence', terminalNoNew: 'No new evidence', terminalExhausted: 'No further grounded evidence probe', finalChain: 'Final frame coverage', finalKnown: 'Present target found; its producer has not been verified', finalUnknown: 'Final presentation target not verified', finalChecked: 'Observed at least one producer of the final target; not full-frame coverage', scanTimedOut: 'Replay segment timed out; available evidence was retained', invalidConclusion: 'Model conclusion format rejected; replay evidence retained', localTitle: 'First-pass local evidence', localProgress: 'Checking local PDB and Shader Cache…', localUnlinked: 'Local file matches do not identify captured modules or shader variants.', localPdb: 'Local binary/PDB matches', localCache: 'Shader candidates in cache', localStack: 'Capture call stacks', localAbsent: 'Not recorded', localPresent: 'Recorded; not mapped to source', localUnknown: 'Unknown', localUnset: 'Not configured', localUnavailable: 'Could not inspect', localEncrypted: 'Encrypted archive; contents unavailable', localUnsupported: 'Unsupported format or missing reader', localPartial: 'Partial check',
        busyScan: 'Scanning with RenderDoc…', cancelPick: 'Cancel selection', busyPick: 'Waiting for the Windows file dialog…', busyDetail: 'Replaying the selected coordinate…',
        incomplete: 'Coverage incomplete; unmeasured targets are not ruled out.', complete: 'Finished within the reported recorded-write scope.',
        backend: 'The bundled dsh-rdc replay backend is unavailable.', failure: 'RDC diagnostics failed.', busyError: 'The previous operation is still finishing. Try again shortly.', retry: 'Check again',
        saved: 'RenderDoc path saved on this computer.',
        pathsTitle: 'Local settings', openSettings: 'Settings', backToDiagnosis: 'Back to diagnosis', followUpPrompt: 'Troubleshooting prompt', copyPrompt: 'Copy prompt', copyDone: 'Copied', copyFailed: 'Automatic copy failed. Select and copy the text manually.', promptPrivacy: 'This includes an evidence summary. Share it only with an approved troubleshooting environment.',
        pathsNote: 'Paths and files remain local. Diagnosis checks symbol identities and supported cache archives locally; only status and counts are used by AI.', checkPath: 'Check recursively', checking: 'Checking path…', matches: 'Candidates', checked: 'Entries checked', skipped: 'Skipped', truncated: 'The check or displayed list is incomplete.', unavailablePath: 'This path could not be checked.', candidateList: 'Candidate files', shown: 'Shown', lastCheck: 'Last check', snapshotReminder: 'This is the saved local result. Recheck after directory contents change.', inventorySaveError: 'This result was not saved; reopening may show the previous saved check.',
        pdbPath: 'PDB', shaderCachePath: 'Shader Cache', noPath: 'Not set',
        chooseFolder: 'Choose folder', choosePdbFile: 'Choose PDB file', chooseCacheArchive: 'Choose archive', clearPath: 'Clear',
        pathSaved: 'Local path saved.', pathCleared: 'Local path cleared.',
      },
      zh: {
        title: 'RDC 诊断', back: '返回会话', local: '抓帧文件仅在本机读取，不会上传。',
        setup: '准备抓帧', locate: '查找 RenderDoc', renderDoc: 'RenderDoc 可执行文件', detecting: '正在查找 RenderDoc…',
        detected: '已自动检测', configured: '已保存在本机插件设置', invalid: '已保存的路径不可用，请重新选择。',
        missing: '未找到 RenderDoc。请选择本机已安装的 qrenderdoc.exe。', chooseExe: '选择 qrenderdoc.exe',
        choose: '选择 .rdc', selection: '抓帧', noCapture: '请选择本机 .rdc；选完不会自动回放。',
        aiStart: '开始 AI 诊断', symptom: '问题现象（可选）', aiBusy: 'AI 正在选择取证步骤并分析…', aiStop: '停止 AI 诊断', aiTitle: 'AI 诊断结果', aiNotice: '点击后，可选的现象描述和精简证据会发给 DSH 默认模型（可能是外部服务）。不发送抓帧或本地路径，请勿填写机密内容。', aiSteps: '取证记录',
        queryInput: '查询输入', replayOutput: '回放输出', gpuInputs: '资源输入绑定', gpuOutputs: '输出目标绑定', readWrite: '读写绑定', beforeWrite: '目标写入前', shadeValue: 'Shader 输出', afterWrite: '目标写入后', noValue: '未采集', rawEvidence: '回放数据（JSON）', testsState: '结果／拒绝原因', evidenceDone: '已完成', evidenceFailed: '取证失败', evidenceCancelled: '已取消', evidenceRunning: '进行中', partialIO: '记录可能不完整，仅显示已保留的数据。', inputPreview: '预览输入纹理', inputNote: '回放中的只读绑定纹理（Mip 0），不是该像素的实际采样值。', inputLoading: '正在本机导出输入纹理…', inputUnavailable: '该绑定没有可导出的输入纹理。',
        screenshot: '本机回放截图', noShot: '未能导出可核对的回放截图。', preview: '参考图：最终呈现画面，不代表异常位置。', targetShot: '所选渲染目标（回放，Mip 0 预览）', where: '定位', shader: 'Shader', wrong: '具体异常', unverified: '未定位 / 证据不足', details: '诊断依据', supported: 'AI 判断 · 有回放依据', unknownShader: '未识别 Shader', possible: '待核对的异常', changed: '抓帧已变化，请重新选择。', blendOn: '混合：开', blendOff: '混合：关', finalShot: '最终呈现画面（本机回放）', intermediate: '异常目标预览（中间纹理，不是最终画面）', observedOnly: '仅有观测，未定位异常', observedFinding: '已观测', replayScope: '实际回放', failedSteps: '未完成的取证', otherGpu: '此设备结果不能验证其他厂商显卡上的故障。', noAnomaly: '未定位异常', failedResource: '资源读写链查询失败', timeoutEvidence: '回放超时', failedEvidence: '回放查询失败', checkedEvents: '已核对事件', coverageSteps: '取证步数', measuredSignal: '实测信号', traceCaution: '这是着色器调试轨迹，不是最终画面的像素证据。', terminalRepeated: '重复请求，无新增证据', terminalNoNew: '没有新增证据', terminalExhausted: '没有更多可核对的取证线索', finalChain: '最终画面覆盖', finalKnown: '已找到呈现目标，尚未核对其写入者', finalUnknown: '尚未核实最终呈现目标', finalChecked: '已核对最终目标至少一个写入者，不代表整帧已检查', scanTimedOut: '部分回放取证超时，已保留现有证据', invalidConclusion: '模型结论未通过格式校验 · 回放证据已保留', localTitle: '首轮本机取证', localProgress: '正在核对本机 PDB 和 Shader Cache…', localUnlinked: '本地文件匹配不等于已匹配抓帧模块或 Shader 变体。', localPdb: '本地 DLL/EXE 与 PDB 匹配', localCache: '缓存内 Shader 候选', localStack: '抓帧调用栈', localAbsent: '未记录', localPresent: '有记录，尚未映射源码', localUnknown: '未知', localUnset: '未配置', localUnavailable: '无法检查', localEncrypted: '归档已加密，无法列出内容', localUnsupported: '不支持此格式或缺少读取工具', localPartial: '检查不完整',
        busyScan: 'RenderDoc 正在扫描…', cancelPick: '取消选择', busyPick: '正在等待 Windows 文件选择窗口…', busyDetail: '正在回放所选坐标…',
        incomplete: '扫描覆盖不完整，不能排除未测量目标的异常。', complete: '已完成本次报告的记录写入范围。',
        backend: '插件内置的 dsh-rdc 回放后端不可用。', failure: 'RDC 诊断失败。', busyError: '上一项操作正在收尾，请稍后重试。', retry: '重新检查',
        saved: '已在本机保存 RenderDoc 路径。',
        pathsTitle: '本地设置', openSettings: '设置', backToDiagnosis: '返回诊断', followUpPrompt: '后续排查提示词', copyPrompt: '复制提示词', copyDone: '已复制', copyFailed: '无法自动复制，请手动选择并复制。', promptPrivacy: '提示词只含取证摘要，复制后请仅分享给获准的排查环境。',
        pathsNote: '路径和原始文件保存在本机。诊断会在本机查验符号身份与支持的缓存归档，只将状态及计数用于 AI 诊断。', checkPath: '递归检查', checking: '正在检查路径…', matches: '已检查范围内找到候选', checked: '已检查项', skipped: '跳过', truncated: '检查或列表受限，结果不完整。', unavailablePath: '无法检查该路径。', candidateList: '候选文件', shown: '显示', lastCheck: '上次检查', snapshotReminder: '这是本机保存的检查结果；目录内容变化后请重新检查。', inventorySaveError: '本次结果未能保存，重新打开后可能仍显示上次保存的结果。',
        pdbPath: 'PDB', shaderCachePath: 'Shader Cache', noPath: '未设置',
        chooseFolder: '选择目录', choosePdbFile: '选择 PDB 文件', chooseCacheArchive: '选择归档文件', clearPath: '清除',
        pathSaved: '已保存本地路径。', pathCleared: '已清除本地路径。',
      },
    };
    const css = `
      .dsh-rdc-panel { box-sizing:border-box; width:100%; min-width:0; height:100%; overflow:auto; scrollbar-gutter:stable; padding:calc(var(--dsh-frame-top-clearance, 0px) + 20px) 12px 36px; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); line-height:1.5; }
      .dsh-rdc-panel *, .dsh-rdc-panel *::before, .dsh-rdc-panel *::after { box-sizing:border-box; }
      .dsh-rdc-panel .rdc-shell { width:100%; max-width:940px; container-type:inline-size; margin-inline:auto; display:grid; grid-template-columns:minmax(0,1fr); gap:16px; }
      .dsh-rdc-panel .rdc-view:not([hidden]) { display:grid; grid-template-columns:minmax(0,1fr); gap:16px; }
      .dsh-rdc-panel .rdc-header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px 16px; padding-inline:calc(var(--rdc-card-pad) + 1px); }
      .dsh-rdc-panel .rdc-header-text,.dsh-rdc-panel .rdc-capture-info { min-width:0; display:grid; gap:4px; }
      .dsh-rdc-panel .rdc-header-text { flex:1 1 12rem; }
      .dsh-rdc-panel { --rdc-card-pad:clamp(12px,3cqi,20px); --rdc-line:var(--dsw-alias-border-l1); --rdc-surface:var(--dsw-alias-bg-layer-1); }
      .dsh-rdc-panel .dsh-rdc-card { min-width:0; display:grid; grid-template-columns:minmax(0,1fr); gap:14px; background:var(--rdc-surface); border:1px solid var(--rdc-line); border-radius:12px; padding:var(--rdc-card-pad); }
      .dsh-rdc-panel .rdc-capture-row,.dsh-rdc-panel .rdc-setting-row { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:8px 16px; min-width:0; }
      .dsh-rdc-panel .rdc-capture-row { padding:12px; background:var(--dsw-alias-bg-base); border:1px solid var(--rdc-line); border-radius:8px; }
      .dsh-rdc-panel .rdc-path-content,.dsh-rdc-panel .rdc-path-group,.dsh-rdc-panel .rdc-field { min-width:0; display:grid; grid-template-columns:minmax(0,1fr); gap:8px; }
      .dsh-rdc-panel .rdc-path-content { gap:0; }
      .dsh-rdc-panel .rdc-path-content > * + * { border-top:1px solid var(--rdc-line); }
      .dsh-rdc-panel .rdc-path-content > * { padding-block:14px; }
      .dsh-rdc-panel .rdc-path-content > :first-child { padding-top:0; }
      .dsh-rdc-panel .rdc-path-content > :last-child { padding-bottom:0; }
      .dsh-rdc-panel :is(h1,h2,h3,p,dl,figure,pre) { margin:0; min-width:0; }
      .dsh-rdc-panel h1 { font-size:clamp(20px,3vw,26px); line-height:1.25; }
      .dsh-rdc-panel h2 { font-size:17px; } .dsh-rdc-panel h3 { font-size:14px; }
      .dsh-rdc-panel :is(.muted,dt,figcaption) { color:var(--dsw-alias-label-secondary); font-size:13px; }
      .dsh-rdc-panel .warn { color:var(--dsw-alias-state-warn-primary); }
      .dsh-rdc-panel [role=alert] { color:var(--dsw-alias-state-error-primary); overflow-wrap:anywhere; }
      .dsh-rdc-panel .row { display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; }
      .dsh-rdc-panel .rdc-result-facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr)); gap:10px 16px; padding:12px; background:var(--dsw-alias-bg-base); border-radius:8px; }
      .dsh-rdc-panel dd { margin:3px 0 0; overflow-wrap:anywhere; font-weight:600; }
      .dsh-rdc-panel .rdc-result-status { justify-self:start; padding:2px 8px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-base); border:1px solid var(--rdc-line); border-radius:6px; font-size:12px; }
      .dsh-rdc-panel .rdc-result-disclosures { display:grid; grid-template-columns:minmax(0,1fr); gap:0; min-width:0; }
      .dsh-rdc-panel .rdc-result-disclosures > details { border-top:1px solid var(--rdc-line); margin:0; min-width:0; }
      .dsh-rdc-panel .rdc-result-disclosures > details > summary { padding:10px 2px; font-weight:600; }
      .dsh-rdc-panel .rdc-result-disclosures > details[open] { padding-bottom:10px; }
      .dsh-rdc-panel .rdc-report-meta { display:flex; flex-wrap:wrap; gap:6px 16px; font-variant-numeric:tabular-nums; }
      .dsh-rdc-panel .rdc-event-list { display:flex; flex-wrap:wrap; gap:6px; margin:0; padding:0; list-style:none; }
      .dsh-rdc-panel .rdc-event-list li { border:1px solid var(--rdc-line); border-radius:5px; padding:2px 7px; font-size:12px; }
      .dsh-rdc-panel .rdc-local-facts { grid-template-columns:minmax(0,1fr); margin-block:4px 8px; }
      .dsh-rdc-panel .rdc-local-facts > div { min-width:0; display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:4px 12px; align-items:baseline; }
      .dsh-rdc-panel .rdc-local-facts dd { margin:0; }
      .dsh-rdc-panel .dsh-rdc-card { overflow-wrap:anywhere; }
      .dsh-rdc-panel button { justify-self:start; min-width:0; min-height:34px; max-width:100%; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:6px 12px; font:inherit; font-size:13px; text-align:center; overflow-wrap:anywhere; cursor:pointer; color:inherit; background:var(--rdc-surface); }
      .dsh-rdc-panel button:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
      .dsh-rdc-panel :focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
      .dsh-rdc-panel button:disabled { cursor:not-allowed; opacity:.55; }
      .dsh-rdc-panel .primary { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); font-weight:650; }
      .dsh-rdc-panel :is(.path,details,figcaption) { overflow-wrap:anywhere; }
      .dsh-rdc-panel textarea { width:100%; min-width:0; resize:vertical; padding:9px; font:inherit; color:inherit; background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l2); border-radius:8px; }
      .dsh-rdc-panel summary { cursor:pointer; padding-block:4px; }
      .dsh-rdc-panel pre { white-space:pre-wrap; overflow-wrap:anywhere; }
      .dsh-rdc-panel .rdc-evidence-step { min-width:0; margin-block:6px; padding:10px 12px; border:1px solid var(--rdc-line); border-radius:8px; }
      .dsh-rdc-panel .rdc-binding-row { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:4px 10px; padding-block:6px; border-bottom:1px solid var(--rdc-line); }
      .dsh-rdc-panel .rdc-binding-row > [role=status] { grid-column:1 / -1; }
      .dsh-rdc-panel .rdc-evidence-values { display:grid; grid-template-columns:minmax(0,1fr); gap:6px; margin-block:6px; }
      .dsh-rdc-panel .rdc-evidence-table { min-width:0; max-width:100%; overflow:auto; }
      .dsh-rdc-panel table { border-collapse:collapse; width:100%; font-size:13px; text-align:left; }
      .dsh-rdc-panel :is(td,th) { padding:6px 8px; border-bottom:1px solid var(--rdc-line); vertical-align:top; }
      .dsh-rdc-panel figure { display:grid; grid-template-columns:minmax(0,1fr); gap:8px; }
      .dsh-rdc-panel img { display:block; max-width:100%; max-height:480px; object-fit:contain; border-radius:8px; background:var(--dsw-alias-bg-base); }
      @container (max-width:560px) { .dsh-rdc-panel :is(.rdc-capture-row,.rdc-setting-row,.rdc-binding-row) { grid-template-columns:minmax(0,1fr); } }
    `;
    function renderVisual(visual, kind, t) {
      if (visual?.kind !== kind || visual.mime !== 'image/png' || !/^[A-Za-z0-9+/=]+$/.test(visual.base64)) {
        return h('p', { className: 'muted' }, t('noShot'));
      }
      const title = t(kind === 'final' ? 'finalShot' : kind === 'input' ? 'inputPreview' : 'targetShot');
      return h('figure', null, h('img', { src: `data:image/png;base64,${visual.base64}`, alt: title }),
        h('figcaption', { className: 'muted' }, kind === 'final' ? `${t('preview')} · ` : '', `EID ${visual.eventId} · ${visual.resourceId} · ${visual.adapter?.vendor ?? '—'}${typeof visual.blendEnabled === 'boolean' ? ` · ${t(visual.blendEnabled ? 'blendOn' : 'blendOff')}` : ''}`));
    }
    function EvidenceSteps({ steps, t, preview, onPreview, busy }) {
      const data = value => Array.isArray(value) ? (value.length ? value.join(', ') : t('noValue')) : value ?? t('noValue');
      const json = value => h('pre', null, JSON.stringify(value, null, 2));
      const group = (label, rows) => h('div', { className: 'rdc-evidence-values' }, h('strong', null, t(label)),
        rows.length ? json(rows) : h('p', { className: 'muted' }, t('noValue')));
      const table = (headers, rows) => h('div', { className: 'rdc-evidence-table', tabIndex: 0 }, h('table', null,
        h('thead', null, h('tr', null, headers.map((label, i) => h('th', { key: i, scope: 'col' }, label)))),
        h('tbody', null, rows.map((cells, i) => h('tr', { key: i }, cells.map((value, j) => h('td', { key: j }, data(value))))))));
      const statuses = { completed: 'evidenceDone', failed: 'evidenceFailed', cancelled: 'evidenceCancelled', running: 'evidenceRunning' };
      return h('details', null, h('summary', null, t('aiSteps')), (steps ?? []).filter(step => step.kind === 'evidence').map(step => {
        const output = step.evidence;
        const bindingList = output?.pipeline?.bindings ?? output?.bindings;
        const historyList = output?.history;
        const bindings = bindingList?.items;
        const history = historyList?.items;
        const topic = [step.action?.mode, step.action?.eventId ? `EID ${step.action.eventId}` : null].filter(Boolean).join(' · ');
        const status = Object.hasOwn(statuses, step.status) ? t(statuses[step.status]) : t('noValue');
        return h('details', { key: step.index, className: 'rdc-evidence-step' },
          h('summary', null, `#${step.index} · ${topic} · ${status}`),
          h('div', { className: 'rdc-evidence-values' }, h('strong', null, t('queryInput')),
            Object.keys(step.action ?? {}).length ? table(['参数 / Parameter', '值 / Value'], Object.entries(step.action)) : t('noValue')),
          h('div', { className: 'rdc-evidence-values' }, h('strong', null, t('replayOutput')),
            !output ? h('p', { className: 'muted' }, t('noValue')) : h(React.Fragment, null,
              output.adapter ? h('p', { className: 'muted' }, [output.adapter.api, output.adapter.vendor].filter(Boolean).join(' · ')) : null,
              Array.isArray(bindings) ? h(React.Fragment, null,
                h('div', { className: 'rdc-evidence-values' }, h('strong', null, t('gpuInputs')),
                  ...bindings.map((row, i) => {
                    if (!['readOnly', 'constantBuffer'].includes(row.kind)) return null;
                    const canShow = ['draw', 'resource'].includes(step.action?.mode) && row.kind === 'readOnly' &&
                      row.staticallyUnused !== true && row.stage && row.resourceId && row.firstMip === 0 && row.firstSlice === 0;
                    const selected = preview?.stepIndex === step.index && preview.bindingIndex === i;
                    return h('div', { key: i, className: 'rdc-binding-row' },
                      h('p', null, [row.stage, row.resourceId, row.slot === undefined ? null : `#${row.slot}`, row.kind].filter(Boolean).join(' · ')),
                      canShow ? h('button', { type: 'button', disabled: Boolean(busy), onClick: () => onPreview(step.index, i) }, t('inputPreview')) : null,
                      selected ? h('div', { className: 'rdc-evidence-values', role: 'status' },
                        preview.loading ? t('inputLoading') : preview.visual ? h(React.Fragment, null,
                          h('p', { className: 'muted' }, t('inputNote')), renderVisual(preview.visual, 'input', t)) : t('inputUnavailable')) : null);
                  }),
                  !bindings.some(row => ['readOnly', 'constantBuffer'].includes(row.kind)) ? h('p', { className: 'muted' }, t('noValue')) : null),
                group('gpuOutputs', bindings.filter(row => ['colorTarget', 'depthTarget'].includes(row.kind))),
                group('readWrite', bindings.filter(row => row.kind === 'readWrite'))) : null,
              Array.isArray(history) && history.length ? table(['EID', t('beforeWrite'), t('shadeValue'), t('afterWrite'), t('testsState')],
                history.map(row => [row.fragmentIndex === undefined ? row.eventId : `${row.eventId} / #${row.fragmentIndex}`, row.before, row.shader, row.after, row.failures?.length ? row.failures : row.passed === true ? '✓' : row.passed === false ? '×' : null])) : null,
              output.historyComplete === false || output.bindingsComplete === false || output.pipeline?.bindingsComplete === false ||
                output.projectionOmitted || bindingList?.omitted > 0 || historyList?.omitted > 0 || output.limitationCount > 0 ? h('p', { className: 'muted' }, t('partialIO')) : null,
              h('details', null, h('summary', null, t('rawEvidence')), json(output)))));
      }));
    }
    function LocalEvidence({ value, t }) {
      if (!value) return null;
      const stateLabel = { unset: 'localUnset', unavailable: 'localUnavailable', encrypted: 'localEncrypted', unsupported: 'localUnsupported' };
      const summary = (row, checked) => {
        const base = row?.state === 'checked' ? checked : t(stateLabel[row?.state] ?? 'localUnknown');
        return `${base}${row?.partial ? ` · ${t('localPartial')}` : ''}`;
      };
      return h('details', null, h('summary', null, t('localTitle')),
        h('dl', { className: 'rdc-result-facts rdc-local-facts' },
          h('div', null, h('dt', null, t('localPdb')), h('dd', null, summary(value.pdb, `${value.pdb?.matchedPairs ?? 0} / ${value.pdb?.checkedPairs ?? 0}`))),
          h('div', null, h('dt', null, t('localCache')), h('dd', null, summary(value.shaderCache, `${value.shaderCache?.shaderEntries ?? 0}${value.shaderCache?.encryptedArchives ? ` · ${t('localEncrypted')} (${value.shaderCache.encryptedArchives})` : ''}`))),
          h('div', null, h('dt', null, t('localStack')), h('dd', null, t(({ present: 'localPresent', absent: 'localAbsent' })[value.captureCallstacks] ?? 'localUnknown')))),
        h('p', { className: 'muted' }, t('localUnlinked')));
    }
    function TroubleshootingPrompt({ text, t }) {
      const [notice, setNotice] = useState(null);
      return h('details', null, h('summary', null, t('followUpPrompt')),
        h('p', { className: 'muted' }, t('promptPrivacy')),
        h('textarea', { readOnly: true, value: text, rows: 12, 'aria-label': t('followUpPrompt') }),
        h('div', { className: 'row' }, h('button', { type: 'button', onClick: async () => {
          try { await navigator.clipboard.writeText(text); setNotice('copyDone'); }
          catch { setNotice('copyFailed'); }
        } }, t('copyPrompt')), notice ? h('span', { role: 'status' }, t(notice)) : null));
    }
    function Icon({ size, active }) {
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': true, fill: 'none',
        stroke: 'currentColor', strokeWidth: active ? 2 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
      h('path', { d: 'M11 4H5v16h15v-8M7 15h3l1.5-4 1.5 4h3M18 3v7m-3.5-3.5h7' }));
    }
    return {
      inject: ['slots', 'connection', 'locale', 'layout'],
      apply(ctx) {
        const layout = ctx.layout;
        ctx.effect(() => ctx.locale.register(PANEL, labels), 'rdc: localized text');
        const t = ctx.locale.bind(PANEL);
        const rpc = async (method, args, signal) => {
          const result = await ctx.connection.rpc.call(CHANNEL, method, args, signal);
          if (!result?.ok) throw Object.assign(new Error(result?.error?.message ?? t('failure')), { code: result?.error?.code });
          return result.value;
        };
        let state = { status: null, failure: null, busy: null, notice: null, capture: null, symptom: "", diagnosis: null, progress: null, inventories: {}, inputVisual: null };
        const listeners = new Set();
        const pending = { current: null };
        const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
        const snapshot = () => state;
        const patch = (next) => { state = { ...state, ...next }; for (const listener of listeners) listener(); };
        const setStatus = (status) => {
          const { inventories, ...details } = status ?? {};
          patch({ status: status ? details : null, ...(inventories ? { inventories } : {}) });
        };
        const setFailure = (failure) => patch({ failure });
        const setBusy = (busy) => patch({ busy });
        const setNotice = (notice) => patch({ notice });
        const setCapture = (capture) => patch({ capture });
          const clearResults = () => patch({ diagnosis: null, inputVisual: null });
          const work = async (method, args, apply) => {
            if (pending.current) return;
            const control = new AbortController();
            pending.current = control;
            setFailure(null); setNotice(null); setBusy(method);
            let timer;
            if (method === 'diagnose') {
              patch({ progress: null });
              timer = setInterval(() => {
                void rpc('progress', {}, control.signal).then(step => {
                  if (!control.signal.aborted && pending.current === control) patch({ progress: step });
                }).catch(() => {});
              }, 1600);
            }
            try {
              const value = await rpc(method, args, control.signal);
              if (!control.signal.aborted) await apply(value, control.signal);
            } catch (error) {
              if (control.signal.aborted) return;
              if (['CHANGED', 'CAPTURE'].includes(error.code) && method !== 'pickCapture') {
                setCapture(null); clearResults();
              }
              if (error.code === 'BACKEND') setStatus(null);
              setFailure(error);
            } finally {
              clearInterval(timer);
              if (pending.current === control) { pending.current = null; setBusy(null); }
            }
          };
        function InventoryResult({ t, result }) {
          if (result.state !== 'ok') return h('div', { role: 'status' },
            h('p', null, t(result.state === 'unset' ? 'noPath' : 'unavailablePath')),
            result.saveFailed ? h('p', { className: 'muted' }, t('inventorySaveError')) : null);
          return h('div', { className: 'rdc-evidence-values' },
            h('p', { role: 'status' }, `${t('matches')}：${result.matched} · ${t('shown')}：${result.files.length} · ${t('checked')}：${result.visited} · ${t('skipped')}：${result.skipped}`),
            result.checkedAt ? h('p', { className: 'muted' }, `${t('lastCheck')}：${new Date(result.checkedAt).toLocaleString()} · ${t(result.saveFailed ? 'inventorySaveError' : 'snapshotReminder')}`) : null,
            result.truncated ? h('p', { className: 'muted' }, t('truncated')) : null,
            result.files.length ? h('details', null, h('summary', null, t('candidateList')),
              h('ul', null, result.files.map(row => h('li', { key: row.path, className: 'path' }, row.path)))) : null);
        }
        function LocalPaths({ t, paths, busy, inventories, renderDoc, ready, chooseExe }) {
          const changePath = (method, kind) => work(method, { kind }, async (value, signal) => {
            if (!value) return; // Cancel leaves the prior path and result untouched.
            const key = kind === 'pdbFile' ? 'pdb' : kind === 'shaderCacheFile' ? 'shaderCache' : kind;
            patch({ inventories: { ...state.inventories, [key]: undefined } });
            setStatus({ ...state.status, paths: value });
            setNotice(method === 'pickPath' ? 'pathSaved' : 'pathCleared');
            if (method !== 'pickPath' || kind !== key || !value[key]) return;
            setBusy('checkPath');
            const result = await rpc('checkPath', { kind: key }, signal);
            if (!signal.aborted) patch({ inventories: { ...state.inventories, [key]: result } });
          });
          const disabled = !paths || Boolean(busy);
          const groups = [
            ['pdb', 'pdbFile', 'pdbPath', 'choosePdbFile'],
            ['shaderCache', 'shaderCacheFile', 'shaderCachePath', 'chooseCacheArchive'],
          ];
          return h('section', { className: 'dsh-rdc-card rdc-path-settings', 'aria-label': t('pathsTitle') },
            h('div', { className: 'rdc-path-content' },
              renderDoc ? h('section', { className: 'rdc-setting-row' },
                h('div', { className: 'rdc-capture-info' }, h('h3', null, t('renderDoc')),
                  h('p', { className: ready ? 'muted path' : 'warn path' }, [t(renderDoc.state), renderDoc.path].filter(Boolean).join(' · '))),
                h('button', { type: 'button', onClick: chooseExe, disabled: Boolean(busy) }, t('chooseExe'))) : null,
              h('p', { className: 'muted' }, t('pathsNote')),
              ...groups.map(([kind, fileKind, label, fileLabel]) => h('section', { key: kind, className: 'rdc-path-group', 'aria-label': t(label) },
                h('h3', null, t(label)),
                h('p', { className: 'path muted', 'aria-live': 'polite' }, paths?.[kind] || t('noPath')),
                h('div', { className: 'row' },
                  h('button', { type: 'button', disabled, onClick: () => changePath('pickPath', kind) }, t('chooseFolder')),
                  h('button', { type: 'button', disabled, onClick: () => changePath('pickPath', fileKind) }, t(fileLabel)),
                  h('button', { type: 'button', disabled: disabled || !paths?.[kind], onClick: () => changePath('clearPath', kind) }, t('clearPath')),
                  h('button', { type: 'button', disabled: disabled || !paths?.[kind],
                    onClick: () => { if (!pending.current) { patch({ inventories: { ...state.inventories, [kind]: undefined } }); void work('checkPath', { kind }, value => patch({ inventories: { ...state.inventories, [kind]: value } })); } } }, t('checkPath'))),
                inventories[kind] ? h(InventoryResult, { t, result: inventories[kind] }) : null))));
        }
        function DiagnosisPanel({ t, settings, openSettings }) {
          const { status, failure, busy, notice, capture, symptom, diagnosis, progress, inventories, inputVisual } = React.useSyncExternalStore(subscribe, snapshot);
          useEffect(() => {
            if (!state.status && !pending.current) void work('status', {}, setStatus);
          }, []);
          const renderDoc = status?.renderDoc;
          const ready = renderDoc?.state === 'configured' || renderDoc?.state === 'detected';
          const chooseExe = () => work('pickExecutable', {}, value => {
            if (value) { setStatus({ ...status, renderDoc: value }); clearResults(); setNotice('saved'); }
          });
          const chooseCapture = () => work('pickCapture', {}, value => {
            if (value) { setCapture(value); clearResults(); patch({ symptom: "" }); }
          });
          const busyLabel = { status: 'detecting', pickExecutable: 'busyPick', pickCapture: 'busyPick', pickPath: 'busyPick', checkPath: 'checking', inputImage: 'inputLoading', diagnose: 'aiBusy' }[busy];
          const observedAdapters = [...new Set((diagnosis?.steps ?? []).flatMap(step => {
            const gpu = step.evidence?.adapter;
            return gpu?.vendor && gpu?.api ? [`${gpu.vendor} / ${gpu.api}`] : [];
          }))];
          const failed = (diagnosis?.steps ?? []).filter(step => step.kind === 'evidence' && step.status !== 'completed');
          const positive = diagnosis?.verdict?.status === 'supported' && Boolean(diagnosis.verdict.anomaly);
          const finalPresent = (diagnosis?.steps ?? []).find(step => step.evidence?.finalPresent)?.evidence.finalPresent;
          const checkedEvents = [...new Set((diagnosis?.steps ?? []).flatMap(step => {
            const ev = step.evidence;
            return [ev?.event?.eventId, ...(ev?.scan?.targets?.items ?? []).filter(row => row.status === 'scanned').map(row => row.eventId),
              ...(ev?.history?.items ?? []).map(row => row.eventId)].filter(Number.isInteger);
          }))];
          const failureLabel = { BUSY: 'busyError', CHANGED: 'changed', BACKEND: 'backend', NO_RENDERDOC: 'missing' }[failure?.code];
          const feedback = h(React.Fragment, null,
              busyLabel === 'busyPick' ? h('button', { type: 'button', onClick: () => pending.current?.abort() }, t('cancelPick')) : null,
              busy === 'diagnose' ? h('button', { type: 'button', onClick: () => pending.current?.abort() }, t('aiStop')) : null,
              busyLabel || notice ? h('p', { role: 'status' }, t(busy === 'diagnose' && progress?.mode === 'localInputs' ? 'localProgress' : busyLabel ?? notice),
                busy === 'diagnose' && progress && progress.mode !== 'localInputs' ? `${progress.index ? ` #${progress.index}` : ''}${progress.mode ? ` · ${progress.mode}` : ''}` : '') : null,
              failure ? h('p', { role: 'alert' }, failureLabel ? t(failureLabel) : failure.message) : null);
          const retry = !status && !busy ? h('button', { type: 'button', onClick: () => work('status', {}, setStatus) }, t('retry')) : null;
          return h(React.Fragment, null,
            h('div', { hidden: !settings, className: 'rdc-view' },
              h(LocalPaths, { t, paths: status?.paths, busy, inventories, renderDoc, ready, chooseExe }),
              retry || busy || notice || failure ? h('section', { className: 'dsh-rdc-card' }, retry, feedback) : null),
            h('div', { hidden: settings, className: 'rdc-view' },
            h('section', { className: 'dsh-rdc-card' }, h('h2', null, t('setup')),
              renderDoc ? h(React.Fragment, null,
                h('div', { className: 'rdc-capture-row' },
                  h('div', { className: 'rdc-capture-info' }, h('h3', null, t('selection')),
                    h('p', { className: 'path muted', 'aria-live': 'polite' }, capture?.path ?? t('noCapture'))),
                  h('button', { type: 'button', onClick: chooseCapture, disabled: Boolean(busy) }, t('choose'))),
                !ready ? h('div', { className: 'row' }, h('p', { className: 'warn' }, t(renderDoc.state)),
                  h('button', { type: 'button', onClick: openSettings }, t('openSettings'))) : null,
                h('label', { className: 'rdc-field' }, t('symptom'), h('textarea', { value: symptom, maxLength: 400, rows: 2, 'aria-describedby': 'rdc-ai-disclosure',
                  onChange: event => patch({ symptom: event.target.value }), disabled: Boolean(busy) })),
                h('p', { className: 'muted', id: 'rdc-ai-disclosure' }, t('aiNotice')),
                h('button', { className: 'primary', type: 'button', disabled: Boolean(busy) || !capture || !ready,
                  onClick: () => { if (!pending.current) { clearResults(); void work('diagnose', { captureId: capture.id, symptom }, value => patch({ diagnosis: value })); } } }, t('aiStart'))) :
                !busy ? h('button', { type: 'button', onClick: () => work('status', {}, setStatus) }, t('retry')) : null,
              feedback),
            diagnosis ? h('section', { className: 'dsh-rdc-card' }, h('h2', { 'aria-live': 'polite' }, t('aiTitle')),
              h('h3', null, positive ? diagnosis.verdict.headline : t('noAnomaly')),
              h('p', { className: 'rdc-result-status' }, t(positive ? 'supported' : diagnosis.conclusionStatus === 'invalidFormat' ? 'invalidConclusion' : 'observedOnly')),
              h('p', null, `${t(positive ? 'wrong' : 'observedFinding')}：${diagnosis.verdict?.finding ?? t('noValue')}`),
              h('div', { className: 'muted rdc-report-meta' },
                observedAdapters.length ? h('span', null, `${t('replayScope')}：${observedAdapters.join(' · ')}`) : null,
                diagnosis.coverage ? h('span', null, `${t('coverageSteps')}：${diagnosis.coverage.attempted} · ${t(({ repeatedSelector: 'terminalRepeated', noNewEvidence: 'terminalNoNew' })[diagnosis.coverage.stopReason] ?? 'terminalExhausted')}`) : null),
              observedAdapters.length ? h('p', { className: 'muted' }, t('otherGpu')) : null,
              diagnosis.coverage?.finalPresentKnown !== undefined ? h('p', { className: 'muted' },
                `${t('finalChain')}：${t(diagnosis.coverage.finalChainChecked ? 'finalChecked' : diagnosis.coverage.finalPresentKnown ? 'finalKnown' : 'finalUnknown')}${finalPresent ? ` · Present EID ${finalPresent.eventId} / ${finalPresent.resourceId}` : ''}`) : null,
              diagnosis.coverage?.timeoutSteps?.length ? h('p', { className: 'warn' },
                `${t('scanTimedOut')} · ${diagnosis.coverage.timeoutSteps.map(index => `#${index}`).join(' · ')}`) : null,
              positive ? h('p', null, `${t('measuredSignal')}：${diagnosis.verdict.anomaly.kind}${diagnosis.verdict.anomaly.source === 'traceSignal' ? ` · ${t('traceCaution')}` : ''}`) : null,

              positive ? h('dl', { className: 'rdc-result-facts' },
                h('div', null, h('dt', null, t('where')), h('dd', null, diagnosis.verdict?.eventId ? `EID ${diagnosis.verdict.eventId}` : t('unverified'))),
                h('div', null, h('dt', null, t('shader')), h('dd', null, diagnosis.verdict?.shaderResourceId ? [diagnosis.targetVisual?.pixelShader?.resourceId === diagnosis.verdict.shaderResourceId ? diagnosis.targetVisual.pixelShader.name : null, diagnosis.verdict.shaderResourceId].filter(Boolean).join(' · ') : t('unknownShader'))),
                diagnosis.verdict?.evidenceStep ? h('div', null, h('dt', null, t('aiSteps')), h('dd', null, `#${diagnosis.verdict.evidenceStep}`)) : null) : null,
              h('h3', null, t('finalShot')),
              renderVisual(diagnosis.visual, 'final', t),
              h('div', { className: 'rdc-result-disclosures' },
                diagnosis.targetVisual ? h('details', null, h('summary', null, t('intermediate')), renderVisual(diagnosis.targetVisual, 'target', t)) : null,
                h(LocalEvidence, { value: diagnosis.localInputs, t }),
                failed.length ? h('details', null, h('summary', null, `${t('failedSteps')} · ${failed.length}`),
                  h('ul', { className: 'rdc-event-list' }, failed.map(step => h('li', { key: step.index },
                    `#${step.index} ${step.action?.mode ?? ''}${step.errorCode ? ` · ${t(({ REPLAY_RESOURCE: 'failedResource', REPLAY_TIMEOUT: 'timeoutEvidence', REPLAY_FAILED: 'failedEvidence' })[step.errorCode] ?? 'failedEvidence')}` : ''}`)))) : null,
                checkedEvents.length ? h('details', null, h('summary', null, `${t('checkedEvents')} · ${checkedEvents.length}`),
                  h('ul', { className: 'rdc-event-list' }, checkedEvents.map(eid => h('li', { key: eid }, `EID ${eid}`)))) : null,
                h('details', null, h('summary', null, t('details')), h('pre', null, diagnosis.text)),
                h(EvidenceSteps, { steps: diagnosis.steps, t, busy, preview: inputVisual,
                  onPreview: (stepIndex, bindingIndex) => {
                    if (pending.current || !diagnosis.runId) return;
                    patch({ inputVisual: { stepIndex, bindingIndex, loading: true } });
                    void work('inputImage', { captureId: capture.id, runId: diagnosis.runId, stepIndex, bindingIndex },
                      visual => patch({ inputVisual: { stepIndex, bindingIndex, visual } })).finally(() => {
                        if (state.inputVisual?.loading) patch({ inputVisual: { stepIndex, bindingIndex, visual: null } });
                      });
                  } }),
                diagnosis.troubleshootingPrompt ? h(TroubleshootingPrompt, { text: diagnosis.troubleshootingPrompt, t }) : null)) : null));
        }
        function Page({ t }) {
          const [settings, setSettings] = useState(false);
          const scroll = useRef(null);
          const heading = useRef(null);
          const changed = useRef(false);
          const diagnosisScroll = useRef(0);
          const settingsButton = useRef(null);
          const navigate = (next) => {
            if (next) diagnosisScroll.current = scroll.current?.scrollTop ?? 0;
            changed.current = true; setSettings(next);
          };
          useEffect(() => {
            if (!changed.current) return;
            scroll.current?.scrollTo({ top: settings ? 0 : diagnosisScroll.current });
            (settings ? heading : settingsButton).current?.focus({ preventScroll: true });
          }, [settings]);
          return h('div', { ref: scroll, className: 'dsh-rdc-panel', 'aria-label': t(settings ? 'pathsTitle' : 'title') }, h('style', null, css),
            h('div', { className: 'rdc-shell' }, h('header', { className: 'rdc-header' },
              h('div', { className: 'rdc-header-text' },
                h('h1', { ref: heading, tabIndex: -1 }, t(settings ? 'pathsTitle' : 'title')),
                !settings ? h('p', { className: 'muted' }, t('local')) : null),
              h('div', { className: 'row' },
                h('button', { type: 'button', onClick: settings ? () => navigate(false) : () => layout.selectPanel(null) }, t(settings ? 'backToDiagnosis' : 'back')),
                !settings ? h('button', { ref: settingsButton, type: 'button', onClick: () => navigate(true) }, t('openSettings')) : null)),
            h(DiagnosisPanel, { t, settings, openSettings: () => navigate(true) })));
        }
        const releaseMain = ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: PANEL }, Page));
        const releaseNav = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, label: () => t('title'), order: 70 }, Icon));
        ctx.on('dispose', () => {
          pending.current?.abort();
          if (layout.panelInfo.getSnapshot().activePanelId === PANEL) layout.selectPanel(null);
          releaseNav(); releaseMain();
        });
      },
    };
  },
});

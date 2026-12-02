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
        comparison: 'Compare two captures locally', compareRun: 'Replay and compare', compareStop: 'Stop comparison',
        compareNote: 'Choose an EID and resource ID separately for each capture. Equal IDs do not identify the same event or resource across files. Both sides use the same pixel and subresource; no model is called.',
        compareA: 'Capture A', compareB: 'Capture B', compareChooseA: 'Choose capture A', compareChoose: 'Choose capture B', comparePoint: 'Shared pixel and subresource',
        compareEvent: 'Event ID (EID)', compareResource: 'Resource ID', compareFragment: 'Fragment', comparePassed: 'Passed', compareRejected: 'Rejected (no reason reported)',
        compareResult: 'Local pixel comparison', compareSetup: 'Choose both captures and enter an EID and resource ID for each. X, Y, mip, slice and sample must be non-negative integers.',
        compareSame: 'Choose two different capture files.', compareCapture: 'Select both captures again.', compareInput: 'Check the EID, resource ID and shared pixel/subresource values.',
        compareCaptureUnavailable: 'This capture changed or could not be read. Choose it again.', compareSelectionUnavailable: 'No evidence is available for this resource or subresource.',
        compareEventUnavailable: 'No retained pixel modification matches this EID. This does not prove that no write occurred.',
        compareReplayUnavailable: 'Pixel replay failed. Check that the coordinate and subresource exist in this capture.', compareOmitted: 'Additional fragments not shown',
        comparePending: 'Replaying each capture locally in order…', compareNoA: 'Choose the primary capture above or here.',
        choose: 'Choose .rdc', selection: 'Capture', noCapture: 'Choose a local .rdc file. Selecting it does not start replay.',
        aiStart: 'Start AI diagnosis', symptom: 'Symptom (optional)', aiBusy: 'AI is choosing evidence and diagnosing…', aiStop: 'Stop AI diagnosis', aiTitle: 'AI diagnosis result', aiNotice: 'Clicking sends your optional symptom and a concise evidence summary to the DSH default model, which may be external. Captures and local paths are not sent.', aiSteps: 'Evidence record',
        queryInput: 'Query input', replayOutput: 'Replay output', gpuInputs: 'Input resource bindings', gpuOutputs: 'Output bindings', readWrite: 'Read/write bindings', beforeWrite: 'Target before write', shadeValue: 'Shader output', afterWrite: 'Target after write', noValue: 'Not captured', rawEvidence: 'Replay data (JSON)', testsState: 'Result / rejection reasons', evidenceDone: 'Completed', evidenceFailed: 'Failed', evidenceCancelled: 'Cancelled', evidenceRunning: 'Running', partialIO: 'Only retained data is shown; the record may be incomplete.', inputPreview: 'Preview input texture', inputNote: 'Read-only bound texture in replay (mip 0), not the actual pixel sample.', inputLoading: 'Exporting texture locally…', inputUnavailable: 'No exportable input texture for this binding.',
        screenshot: 'Local replay screenshot', noShot: 'No verifiable replay screenshot is available.', preview: 'Reference: final replay image, not the location of the issue.', targetShot: 'Selected render target (replay, mip 0 preview)', where: 'Location', shader: 'Shader', wrong: 'Observed issue', unverified: 'Not localized / insufficient evidence', details: 'Diagnosis details', supported: 'AI finding with replay references', unknownShader: 'Shader not identified', possible: 'Unverified issue', changed: 'Capture changed. Choose it again.', blendOn: 'Blend: on', blendOff: 'Blend: off', finalShot: 'Final presented frame (local replay)', intermediate: 'Anomalous target preview (intermediate texture, not the final frame)', observedOnly: 'Observations only; no anomaly localized', observedFinding: 'Observed', replayScope: 'Actual replay', failedSteps: 'Incomplete evidence steps', otherGpu: 'Results on this device do not verify faults on other GPU vendors.', noAnomaly: 'No anomaly localized', failedResource: 'Resource usage query failed', timeoutEvidence: 'Replay timed out', failedEvidence: 'Replay query failed', checkedEvents: 'Checked events', coverageSteps: 'Evidence steps', measuredSignal: 'Observed signal', traceCaution: 'This is a shader debug trace, not display-pixel evidence.', terminalRepeated: 'Repeated request; no new evidence', terminalNoNew: 'No new evidence', terminalExhausted: 'No further grounded evidence probe', finalChain: 'Final frame coverage', finalKnown: 'Present target found; its latest graphics writer has not been verified', finalUnknown: 'Final presentation target not verified', finalChecked: 'Observed at least one producer of the final target; not full-frame coverage', scanTimedOut: 'Replay segment timed out; available evidence was retained', invalidConclusion: 'Model conclusion format rejected; replay evidence retained', localTitle: 'First-pass local evidence', localProgress: 'Checking local PDB and Shader Cache…', localUnlinked: 'Local file matches do not identify captured modules or shader variants.', localPdb: 'Local binary/PDB matches', localCache: 'Shader candidates in cache', localStack: 'Capture call stacks', localAbsent: 'Not recorded', localPresent: 'Recorded; not mapped to source', localUnknown: 'Unknown', localUnset: 'Not configured', localUnavailable: 'Could not inspect', localEncrypted: 'Encrypted archive; contents unavailable', localUnsupported: 'Unsupported format or missing reader', localPartial: 'Partial check',
        compareAlignment: 'Same numeric point and subresource only. Pixel and fragment correspondence across captures is not inferred.',
        compareStopped: 'Comparison cancelled.', diagnoseStopped: 'Diagnosis cancelled.', terminalLocalBudget: 'Local evidence limit reached',
        localFinding: 'Review the completed local checks and coverage gaps. Check the DSH default model before retrying.',
        localReport: 'Local replay evidence', modelUnavailable: 'Model unavailable; local evidence retained',
        chainTitle: 'Final-frame resource chain', chainNote: 'Resource relationships are not pixel mappings or proof of root cause. Input texture snapshots are post-event readbacks, not shader-sampled values.',
        chainWriter: 'Present writer', chainTransfer: 'Copy / resolve source', chainShader: 'Shader input', chainPrior: 'Earlier writer',
        chainInput: 'Post-event input texture snapshot', chainOutput: 'Output snapshot', chainGap: 'Unverified links', chainSignal: 'Measured signals',
        chainWhole: 'Scanned subresource', chainCandidate: 'Example texel', chainPixel: 'Pixel history after write',
        chainReason_replayLimit: "Replay limit reached",
        chainReason_replayTimeout: "Replay timed out",
        chainReason_observationLimit: "Observation list capped",
        chainReason_snapshotLimited: "Texture readback was incomplete",
        chainReason_snapshotUnavailable: "Texture readback unavailable",
        chainReason_pixelUnavailable: "No verified pixel write at this event",
        chainReason_pixelLimited: "Pixel history incomplete",
        chainReason_usageUnavailable: "Resource history unavailable",
        chainReason_usageIncomplete: "Resource history incomplete",
        chainReason_sameEventWrite: "Input also written at this event",
        chainReason_inputNotTexture: "Input is not a texture",
        chainReason_inputTypeUnknown: "Input resource type unverified",
        chainReason_inputViewNotScanned: "Bound input view was not read back",
        chainReason_depthLimit: "Upstream depth limit reached",
        chainReason_ambiguousPriorWriter: "Prior writer is ambiguous",
        chainReason_transferDestinationUnverified: "Transfer destination unverified",
        chainReason_noRecordedPriorWriter: "No earlier writer in the available records",
        chainReason_nodeLimit: "Chain node limit reached",
        chainReason_writerBoundary: "Tracked write is a chain boundary",
        chainReason_transferSourceUnverified: "Transfer source unverified",
        chainReason_writerStageUnsupported: "Writer stage is not covered",
        chainReason_writerBindingUnverified: "Writer binding unverified",
        chainReason_bindingsIncomplete: "Shader bindings incomplete",
        chainReason_selfReadBinding: "Read refers to the same output resource",
        chainReason_inputLimit: "Shader input limit reached",
        chainReason_presentWritesIncomplete: "Present write list incomplete",
        chainReason_noRecordedPresentWriter: "No recorded Present writer",
        chainReason_latestPresentWriterUnverified: "Latest Present writer unverified",
        chainReason_ambiguousPresentWriter: "Latest Present writer is ambiguous",
        timingTitle: 'Replay timings', timingTotal: 'Total replay request', timingProcess: 'Replay process (inclusive)', timingReport: 'Report decoding',
        timingInit: 'Replay initialization', timingOpen: 'Open capture', timingEvent: 'Switch event', timingRead: 'Read back', timingDecode: 'Decode values',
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
        comparison: '本机对照两份抓帧', compareRun: '回放并对照', compareStop: '停止对照',
        compareNote: '请分别填写每份抓帧内的 EID 和资源 ID。不同文件中的相同 ID 不代表同一事件或资源。两侧使用同一像素和子资源，不调用模型。',
        compareA: '抓帧 A', compareB: '抓帧 B', compareChooseA: '选择抓帧 A', compareChoose: '选择抓帧 B', comparePoint: '共用像素与子资源',
        compareEvent: '事件 ID（EID）', compareResource: '资源 ID', compareFragment: '片段', comparePassed: '通过', compareRejected: '未通过（未报告原因）',
        compareResult: '本机像素对照结果', compareSetup: '选择两份抓帧，分别填写 EID 和资源 ID。X、Y、Mip、Slice 和 Sample 必须是非负整数。',
        compareSame: '请选择两份不同的抓帧文件。', compareCapture: '请重新选择两份抓帧。', compareInput: '请检查 EID、资源 ID 和共用像素／子资源的取值。',
        compareCaptureUnavailable: '这份抓帧已变化或无法读取，请重新选择。', compareSelectionUnavailable: '未能取得指定资源或子资源的证据。',
        compareEventUnavailable: '已保留的像素修改记录中没有匹配此 EID 的记录。这不能证明没有发生写入。',
        compareReplayUnavailable: '像素回放失败，请检查该抓帧中是否存在指定坐标和子资源。', compareOmitted: '未显示的片段数',
        comparePending: '正在本机依次回放两份抓帧…', compareNoA: '可在上方或此处选择主抓帧。',
        choose: '选择 .rdc', selection: '抓帧', noCapture: '请选择本机 .rdc；选完不会自动回放。',
        aiStart: '开始 AI 诊断', symptom: '问题现象（可选）', aiBusy: 'AI 正在选择取证步骤并分析…', aiStop: '停止 AI 诊断', aiTitle: 'AI 诊断结果', aiNotice: '点击后，可选的现象描述和精简证据会发给 DSH 默认模型（可能是外部服务）。不发送抓帧或本地路径，请勿填写机密内容。', aiSteps: '取证记录',
        queryInput: '查询输入', replayOutput: '回放输出', gpuInputs: '资源输入绑定', gpuOutputs: '输出目标绑定', readWrite: '读写绑定', beforeWrite: '目标写入前', shadeValue: 'Shader 输出', afterWrite: '目标写入后', noValue: '未采集', rawEvidence: '回放数据（JSON）', testsState: '结果／拒绝原因', evidenceDone: '已完成', evidenceFailed: '取证失败', evidenceCancelled: '已取消', evidenceRunning: '进行中', partialIO: '记录可能不完整，仅显示已保留的数据。', inputPreview: '预览输入纹理', inputNote: '回放中的只读绑定纹理（Mip 0），不是该像素的实际采样值。', inputLoading: '正在本机导出输入纹理…', inputUnavailable: '该绑定没有可导出的输入纹理。',
        screenshot: '本机回放截图', noShot: '未能导出可核对的回放截图。', preview: '参考图：最终呈现画面，不代表异常位置。', targetShot: '所选渲染目标（回放，Mip 0 预览）', where: '定位', shader: 'Shader', wrong: '具体异常', unverified: '未定位 / 证据不足', details: '诊断依据', supported: 'AI 判断 · 有回放依据', unknownShader: '未识别 Shader', possible: '待核对的异常', changed: '抓帧已变化，请重新选择。', blendOn: '混合：开', blendOff: '混合：关', finalShot: '最终呈现画面（本机回放）', intermediate: '异常目标预览（中间纹理，不是最终画面）', observedOnly: '仅有观测，未定位异常', observedFinding: '已观测', replayScope: '实际回放', failedSteps: '未完成的取证', otherGpu: '此设备结果不能验证其他厂商显卡上的故障。', noAnomaly: '未定位异常', failedResource: '资源读写链查询失败', timeoutEvidence: '回放超时', failedEvidence: '回放查询失败', checkedEvents: '已核对事件', coverageSteps: '取证步数', measuredSignal: '实测信号', traceCaution: '这是着色器调试轨迹，不是最终画面的像素证据。', terminalRepeated: '重复请求，无新增证据', terminalNoNew: '没有新增证据', terminalExhausted: '没有更多可核对的取证线索', finalChain: '最终画面覆盖', finalKnown: '已找到呈现目标，尚未核对最新图形写入者', finalUnknown: '尚未核实最终呈现目标', finalChecked: '已核对最终目标至少一个写入者，不代表整帧已检查', scanTimedOut: '部分回放取证超时，已保留现有证据', invalidConclusion: '模型结论未通过格式校验 · 回放证据已保留', localTitle: '首轮本机取证', localProgress: '正在核对本机 PDB 和 Shader Cache…', localUnlinked: '本地文件匹配不等于已匹配抓帧模块或 Shader 变体。', localPdb: '本地 DLL/EXE 与 PDB 匹配', localCache: '缓存内 Shader 候选', localStack: '抓帧调用栈', localAbsent: '未记录', localPresent: '有记录，尚未映射源码', localUnknown: '未知', localUnset: '未配置', localUnavailable: '无法检查', localEncrypted: '归档已加密，无法列出内容', localUnsupported: '不支持此格式或缺少读取工具', localPartial: '检查不完整',
        compareAlignment: '只使用相同的数值坐标和子资源，不推断两份抓帧的画面像素或片段是否对应。',
        compareStopped: '已取消对照。', diagnoseStopped: '已取消诊断。', terminalLocalBudget: '已达到本机取证上限',
        localFinding: '请查看已完成的本机取证和尚未覆盖的范围。重试前可检查 DSH 默认模型设置。',
        localReport: '本机回放证据', modelUnavailable: '模型不可用，已保留本机证据',
        chainTitle: '最终画面资源链', chainNote: '资源关系不证明跨纹理像素对齐或故障根因。输入纹理快照是事件后读回，不是 Shader 实际采样值。',
        chainWriter: '呈现目标的写入者', chainTransfer: '复制／解析源', chainShader: 'Shader 输入', chainPrior: '上游写入者',
        chainInput: '事件后的输入纹理快照', chainOutput: '输出快照', chainGap: '尚未核实的环节', chainSignal: '实测信号',
        chainWhole: '子资源扫描', chainCandidate: '示例纹素', chainPixel: '像素历史写入后值',
        chainReason_replayLimit: "已达到回放步数上限",
        chainReason_replayTimeout: "这一步回放超时",
        chainReason_observationLimit: "实测信号列表达到上限",
        chainReason_snapshotLimited: "纹理读回不完整",
        chainReason_snapshotUnavailable: "未取得纹理读回",
        chainReason_pixelUnavailable: "没有取得该事件的有效像素写入",
        chainReason_pixelLimited: "像素历史不完整",
        chainReason_usageUnavailable: "未取得资源读写记录",
        chainReason_usageIncomplete: "资源读写记录不完整",
        chainReason_sameEventWrite: "该事件同时写入此输入",
        chainReason_inputNotTexture: "输入不是纹理",
        chainReason_inputTypeUnknown: "未核实输入资源类型",
        chainReason_inputViewNotScanned: "未读回绑定的输入视图",
        chainReason_depthLimit: "已达到上游追踪层数上限",
        chainReason_ambiguousPriorWriter: "上游写入者不唯一",
        chainReason_transferDestinationUnverified: "未核实传输目标",
        chainReason_noRecordedPriorWriter: "可用记录中没有上游写入者",
        chainReason_nodeLimit: "已达到链路节点上限",
        chainReason_writerBoundary: "此类写入暂不能继续向上追查",
        chainReason_transferSourceUnverified: "未核实传输源",
        chainReason_writerStageUnsupported: "尚不支持追查此写入阶段",
        chainReason_writerBindingUnverified: "未核实写入绑定",
        chainReason_bindingsIncomplete: "Shader 绑定不完整",
        chainReason_selfReadBinding: "读取绑定指向同一输出资源",
        chainReason_inputLimit: "已达到 Shader 输入追踪数量上限",
        chainReason_presentWritesIncomplete: "呈现目标写入列表不完整",
        chainReason_noRecordedPresentWriter: "未找到呈现目标写入者",
        chainReason_latestPresentWriterUnverified: "不能核实最新呈现写入者",
        chainReason_ambiguousPresentWriter: "最新呈现写入者不唯一",
        timingTitle: '回放耗时', timingTotal: '取证请求总耗时', timingProcess: '回放进程总耗时', timingReport: '报告解码',
        timingInit: '回放初始化', timingOpen: '打开抓帧', timingEvent: '切换事件', timingRead: '读回数据', timingDecode: '解码数值',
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
      .dsh-rdc-panel .rdc-comparison { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
      .dsh-rdc-panel .rdc-comparison-side { padding:12px; border:1px solid var(--rdc-line); border-radius:8px; }
      .dsh-rdc-panel .rdc-comparison-point { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,85px),1fr)); gap:8px; }
      .dsh-rdc-panel .rdc-comparison tbody th { font-weight:normal; }
      @container (max-width:650px) { .dsh-rdc-panel .rdc-comparison { grid-template-columns:minmax(0,1fr); } }
      .dsh-rdc-panel :is(textarea,.rdc-comparison-field) { width:100%; min-width:0; resize:vertical; padding:9px; font:inherit; color:inherit; background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l2); border-radius:8px; }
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
    const pointKeys = ['x', 'y', 'mip', 'slice', 'sample'];
    const pointLabels = { x: 'X', y: 'Y', mip: 'Mip', slice: 'Slice', sample: 'Sample' };
    const comparisonMethods = ['pickComparisonCapture', 'comparePixels'];
    const decimal = (value, min) => /^[0-9]+$/.test(value) && Number(value) >= min && Number(value) <= 0xfffffffe;
    const resourceInput = /^(?:ResourceId::)?[1-9][0-9]{0,19}$/;
    function ComparisonResults({ value, t }) {
      const format = sample => Array.isArray(sample) && sample.length ? sample.join(', ') : t('noValue');
      const states = { captureUnavailable: 'compareCaptureUnavailable', selectionUnavailable: 'compareSelectionUnavailable',
        eventUnavailable: 'compareEventUnavailable', replayUnavailable: 'compareReplayUnavailable', replayTimeout: 'timeoutEvidence' };
      const side = (row, label) => h('section', { className: 'rdc-comparison-side rdc-field' }, h('h3', null, t(label)),
        h('p', { className: 'path muted' }, `EID ${row.eventId} · ${row.resourceId}`,
          row.adapter?.api ? ` · ${row.adapter.api}${row.adapter.vendor ? ` / ${row.adapter.vendor}` : ''}` : ''),
        row.status === 'observed' ? h('div', { className: 'rdc-evidence-table', tabIndex: 0, 'aria-label': `${t(label)} · ${t('compareResult')}` }, h('table', null,
          h('thead', null, h('tr', null, ...['compareFragment', 'beforeWrite', 'shadeValue', 'afterWrite', 'testsState'].map(key =>
            h('th', { key, scope: 'col' }, t(key))))),
          h('tbody', null, ...row.rows.map((entry, index) => h('tr', { key: index },
            h('th', { scope: 'row' }, entry.fragmentIndex ?? t('noValue')),
            ...[entry.before, entry.shader, entry.after].map((sample, cell) => h('td', { key: cell }, format(sample))),
            h('td', null, entry.failures?.length ? format(entry.failures) :
              t(entry.passed === true ? 'comparePassed' : entry.passed === false ? 'compareRejected' : 'noValue'))))))) :
          h('p', { className: 'muted' }, t(states[row.status] ?? 'noValue')),
        row.historyComplete === false ? h('p', { className: 'muted' }, t('partialIO')) : null,
        row.omittedRows > 0 ? h('p', { className: 'muted' }, `${t('compareOmitted')}: ${row.omittedRows}`) : null,
        row.limitations?.length ? h('ul', null, ...row.limitations.map((item, index) => h('li', { key: index, className: 'muted' }, item))) : null);
      return h(React.Fragment, null, h('h3', { role: 'status' }, t('compareResult')),
        h('p', { className: 'muted' }, pointKeys.map(key => `${pointLabels[key]} ${value.point[key]}`).join(' · ')),
        h('p', { className: 'muted' }, t('compareAlignment')),
        h('div', { className: 'rdc-comparison' }, side(value.left, 'compareA'), side(value.right, 'compareB')));
    }

    function ComparisonPanel({ t, ready, busy, capture, compareCapture, input, result, update, chooseA, chooseB, run, feedback }) {
      const field = (key, label, numeric = true) => h('label', { key, className: 'rdc-field' }, label,
        h('input', { className: 'rdc-comparison-field', value: input[key], inputMode: numeric ? 'numeric' : 'text',
          autoComplete: 'off', spellCheck: false, disabled: Boolean(busy), maxLength: numeric ? 10 : 32,
          ...(!numeric ? { placeholder: 'ResourceId::…' } : {}), onChange: event => update(key, event.target.value),
        }));
      const side = (label, selected, suffix) => h('section', { className: 'rdc-comparison-side rdc-field' }, h('h3', null, t(label)),
        h('p', { className: 'path muted', 'aria-live': 'polite' }, selected?.path ?? t(suffix === 'A' ? 'compareNoA' : 'noCapture')),
        h('button', { type: 'button', onClick: suffix === 'A' ? chooseA : chooseB, disabled: Boolean(busy) }, t(suffix === 'A' ? 'compareChooseA' : 'compareChoose')),
        field(`event${suffix}`, `${t(label)} · ${t('compareEvent')}`), field(`resource${suffix}`, `${t(label)} · ${t('compareResource')}`, false));
      const valid = decimal(input.eventA, 1) && decimal(input.eventB, 1) &&
        resourceInput.test(input.resourceA) && resourceInput.test(input.resourceB) && pointKeys.every(key => decimal(input[key], 0));
      return h('section', { className: 'dsh-rdc-card' }, h('h2', null, t('comparison')),
        h('p', { className: 'muted' }, t('compareNote')),
        h('div', { className: 'rdc-comparison' }, side('compareA', capture, 'A'), side('compareB', compareCapture, 'B')),
        h('h3', null, t('comparePoint')), h('div', { className: 'rdc-comparison-point' }, pointKeys.map(key => field(key, pointLabels[key]))),
        !capture || !compareCapture || !valid ? h('p', { className: 'muted' }, t('compareSetup')) : null,
        h('button', { className: 'primary', type: 'button', disabled: Boolean(busy) || !ready || !capture || !compareCapture || !valid, onClick: run }, t('compareRun')),
        feedback, result ? h(ComparisonResults, { t, value: result }) : null);
    }

    function ReplayTiming({ value, t }) {
      if (value?.schemaVersion !== 1) return null;
      const ms = value => `${Math.round(value * 10) / 10} ms`;
      const host = { totalMs: 'timingTotal', processMs: 'timingProcess', reportDecodeMs: 'timingReport' };
      const phases = { replayInit: 'timingInit', open: 'timingOpen', eventSwitch: 'timingEvent', readback: 'timingRead', decode: 'timingDecode' };
      const rows = [...Object.entries(host).map(([key, label]) => [label, value.host?.[key]]),
        ...Object.entries(phases).map(([key, label]) => [label, value.phases?.[key]?.ms, value.phases?.[key]?.calls])];
      return h('details', null, h('summary', null, t('timingTitle')),
        h('ul', { className: 'rdc-event-list' }, rows.filter(([, elapsed]) => Number.isFinite(elapsed)).map(([label, elapsed, calls]) =>
          h('li', { key: label }, `${t(label)} · ${ms(elapsed)}${calls === undefined ? '' : ` (${calls}×)`}`))));
    }
    function FrameProvenance({ value, t }) {
      if (!value?.present) return null;
      const location = row => `EID ${row.eventId} · ${row.resourceId}`;
      const sourceLabel = { scanTarget: 'chainWhole', scanCandidate: 'chainCandidate', pixelAfter: 'chainPixel' };
      const pointText = row => [Number.isInteger(row.x) && Number.isInteger(row.y) ? `(${row.x}, ${row.y})` : null,
        ...Object.entries({ mip: 'Mip', slice: 'Slice', sample: 'Sample' }).map(([key, label]) =>
          Number.isInteger(row[key]) ? `${label} ${row[key]}` : null)].filter(Boolean).join(' / ');
      const edgeLabel = { presentWriter: 'chainWriter', transferSource: 'chainTransfer', shaderInput: 'chainShader', priorWriter: 'chainPrior' };
      const references = steps => (steps ?? []).map(step => `#${step}`).join(', ');
      return h('details', null, h('summary', null, t('chainTitle')),
        h('p', { className: 'muted' }, t('chainNote')),
        h('p', null, `Present · ${location(value.present)} · ${references([value.present.evidenceStep])}`),
        h('ul', { className: 'rdc-event-list' }, value.edges.map((row, i) => h('li', { key: i },
          `${t(edgeLabel[row.kind] ?? 'chainTitle')}：${location(row.from)} → ${location(row.to)} · ${references(row.evidenceSteps)}`))),
        value.observations.length ? h(React.Fragment, null, h('strong', null, t('chainSignal')),
          h('ul', { className: 'rdc-event-list' }, value.observations.map((row, i) => h('li', { key: i },
            `${t(row.role === 'input' ? 'chainInput' : 'chainOutput')} · ${location(row)} · ${t(sourceLabel[row.source] ?? 'chainSignal')}${pointText(row) ? ` · ${pointText(row)}` : ''} · ${row.kind} · ${references([row.evidenceStep])}`)))) : null,
        value.gaps.length ? h(React.Fragment, null, h('strong', null, t('chainGap')),
          h('ul', { className: 'rdc-event-list' }, value.gaps.map((row, i) => h('li', { key: i },
            `${location(row)} · ${t(`chainReason_${row.code}`)}${row.evidenceStep ? ` · #${row.evidenceStep}` : ''}`)))) : null);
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
              h(ReplayTiming, { value: step.timings, t }),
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
        let state = { status: null, failure: null, busy: null, notice: null, capture: null, symptom: "", diagnosis: null, progress: null, inventories: {}, inputVisual: null, compareCapture: null, compareResult: null,
          compareInput: { eventA: '', resourceA: '', eventB: '', resourceB: '', x: '', y: '', mip: '0', slice: '0', sample: '0' } };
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
              if (['CHANGED', 'CAPTURE'].includes(error.code) && !['pickCapture', 'pickComparisonCapture'].includes(method)) {
                setCapture(null); clearResults(); patch({ compareResult: null });
              }
              if (error.code === 'BACKEND') setStatus(null);
              if (comparisonMethods.includes(method) && error.code === 'COMPARISON_CAPTURE') {
                patch({ capture: null, compareCapture: null, compareResult: null }); clearResults();
              }
              setFailure({ message: error.message, code: error.code, method });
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
          const { status, failure, busy, notice, capture, symptom, diagnosis, progress, inventories, inputVisual,
            compareCapture, compareInput, compareResult } = React.useSyncExternalStore(subscribe, snapshot);
          useEffect(() => {
            if (!state.status && !pending.current) void work('status', {}, setStatus);
          }, []);
          const renderDoc = status?.renderDoc;
          const ready = renderDoc?.state === 'configured' || renderDoc?.state === 'detected';
          const chooseExe = () => work('pickExecutable', {}, value => {
            if (value) { setStatus({ ...status, renderDoc: value }); clearResults(); patch({ compareResult: null }); setNotice('saved'); }
          });
          const chooseCapture = () => work('pickCapture', {}, value => {
            if (value) {
              setCapture(value); clearResults();
              patch({ symptom: '', compareResult: null, compareInput: { ...state.compareInput, eventA: '', resourceA: '' } });
            }
          });
          const chooseComparisonCapture = () => work('pickComparisonCapture', {}, value => {
            if (value) patch({ compareCapture: value, compareResult: null, compareInput: { ...state.compareInput, eventB: '', resourceB: '' } });
          });
          const updateComparison = (key, value) => patch({ compareInput: { ...state.compareInput, [key]: value }, compareResult: null,
            ...(comparisonMethods.includes(state.failure?.method) ? { failure: null } : {}) });
          const compare = () => {
            if (pending.current) return;
            patch({ compareResult: null });
            void work('comparePixels', { captureId: capture.id, comparisonCaptureId: compareCapture.id,
              eventId: Number(compareInput.eventA), resourceId: compareInput.resourceA,
              comparisonEventId: Number(compareInput.eventB), comparisonResourceId: compareInput.resourceB,
              ...Object.fromEntries(pointKeys.map(key => [key, Number(compareInput[key])])),
            }, value => {
              patch({ compareResult: value, ...(value.left.status === 'captureUnavailable' ? { capture: null } : {}),
                ...(value.right.status === 'captureUnavailable' ? { compareCapture: null } : {}) });
              if (value.left.status === 'captureUnavailable') clearResults();
            });
          };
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
          const failureLabel = { BUSY: 'busyError', CHANGED: 'changed', BACKEND: 'backend', NO_RENDERDOC: 'missing',
            COMPARISON_SAME: 'compareSame', COMPARISON_CAPTURE: 'compareCapture', COMPARISON_INPUT: 'compareInput' }[failure?.code];
          const failureText = failure && h('p', { role: 'alert' }, failureLabel ? t(failureLabel) : failure.message);
          const comparing = comparisonMethods.includes(busy);
          const comparisonError = comparisonMethods.includes(failure?.method);
          const compareFeedback = h(React.Fragment, null,
            comparing ? h('div', { className: 'row' },
              h('button', { type: 'button', onClick: () => { pending.current?.abort(); if (busy === 'comparePixels') setNotice('compareStopped'); } }, t(busy === 'comparePixels' ? 'compareStop' : 'cancelPick')),
              h('p', { role: 'status' }, t(busy === 'comparePixels' ? 'comparePending' : 'busyPick'))) : null,
            notice === 'compareStopped' && !comparing ? h('p', { role: 'status' }, t(notice)) : null,
            comparisonError ? failureText : null);
          const feedback = h(React.Fragment, null,
              busyLabel === 'busyPick' ? h('button', { type: 'button', onClick: () => pending.current?.abort() }, t('cancelPick')) : null,
              busy === 'diagnose' ? h('button', { type: 'button', onClick: () => { pending.current?.abort(); setNotice('diagnoseStopped'); } }, t('aiStop')) : null,
              busyLabel || (notice && notice !== 'compareStopped') ? h('p', { role: 'status' }, t(busy === 'diagnose' && progress?.mode === 'localInputs' ? 'localProgress' : busyLabel ?? notice),
                busy === 'diagnose' && progress && progress.mode !== 'localInputs' ? `${progress.index ? ` #${progress.index}` : ''}${progress.mode ? ` · ${progress.mode}` : ''}` : '') : null,
              !comparisonError ? failureText : null);
          const retry = !status && !busy ? h('button', { type: 'button', onClick: () => work('status', {}, setStatus) }, t('retry')) : null;
          return h(React.Fragment, null,
            h('div', { hidden: !settings, className: 'rdc-view' },
              h(LocalPaths, { t, paths: status?.paths, busy, inventories, renderDoc, ready, chooseExe }),
              retry || busy || notice || failure ? h('section', { className: 'dsh-rdc-card' }, retry, feedback, compareFeedback) : null),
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
            diagnosis ? h('section', { className: 'dsh-rdc-card' }, h('h2', { 'aria-live': 'polite' }, t(diagnosis.conclusionStatus === 'modelUnavailable' ? 'localReport' : 'aiTitle')),
              h('h3', null, positive ? diagnosis.verdict.headline : t('noAnomaly')),
              h('p', { className: 'rdc-result-status' }, t(positive ? 'supported' : ({ invalidFormat: 'invalidConclusion', modelUnavailable: 'modelUnavailable' })[diagnosis.conclusionStatus] ?? 'observedOnly')),
              h('p', null, `${t(positive ? 'wrong' : 'observedFinding')}：${diagnosis.conclusionStatus === 'modelUnavailable' ? t('localFinding') : diagnosis.conclusionStatus === 'invalidFormat' ? t('invalidConclusion') : diagnosis.verdict?.finding ?? t('noValue')}`),
              h('div', { className: 'muted rdc-report-meta' },
                observedAdapters.length ? h('span', null, `${t('replayScope')}：${observedAdapters.join(' · ')}`) : null,
                diagnosis.coverage ? h('span', null, `${t('coverageSteps')}：${diagnosis.coverage.attempted} · ${t(({ repeatedSelector: 'terminalRepeated', noNewEvidence: 'terminalNoNew', localFallbackBudget: 'terminalLocalBudget' })[diagnosis.coverage.stopReason] ?? 'terminalExhausted')}`) : null),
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
                h(FrameProvenance, { value: diagnosis.provenance, t }),
                h(LocalEvidence, { value: diagnosis.localInputs, t }),
                failed.length ? h('details', null, h('summary', null, `${t('failedSteps')} · ${failed.length}`),
                  h('ul', { className: 'rdc-event-list' }, failed.map(step => h('li', { key: step.index },
                    `#${step.index} ${step.action?.mode ?? ''}${step.errorCode ? ` · ${t(({ REPLAY_RESOURCE: 'failedResource', REPLAY_TIMEOUT: 'timeoutEvidence', REPLAY_FAILED: 'failedEvidence' })[step.errorCode] ?? 'failedEvidence')}` : ''}`)))) : null,
                checkedEvents.length ? h('details', null, h('summary', null, `${t('checkedEvents')} · ${checkedEvents.length}`),
                  h('ul', { className: 'rdc-event-list' }, checkedEvents.map(eid => h('li', { key: eid }, `EID ${eid}`)))) : null,
                h('details', null, h('summary', null, t('details')), h('pre', null, diagnosis.conclusionStatus === 'modelUnavailable' ? t('localFinding') : diagnosis.conclusionStatus === 'invalidFormat' ? t('invalidConclusion') : diagnosis.text)),
                h(EvidenceSteps, { steps: diagnosis.steps, t, busy, preview: inputVisual,
                  onPreview: (stepIndex, bindingIndex) => {
                    if (pending.current || !diagnosis.runId) return;
                    patch({ inputVisual: { stepIndex, bindingIndex, loading: true } });
                    void work('inputImage', { captureId: capture.id, runId: diagnosis.runId, stepIndex, bindingIndex },
                      visual => patch({ inputVisual: { stepIndex, bindingIndex, visual } })).finally(() => {
                        if (state.inputVisual?.loading) patch({ inputVisual: { stepIndex, bindingIndex, visual: null } });
                      });
                  } }),
                diagnosis.troubleshootingPrompt ? h(TroubleshootingPrompt, { text: diagnosis.troubleshootingPrompt, t }) : null)) : null,
             renderDoc ? h(ComparisonPanel, { t, ready, busy, capture, compareCapture, input: compareInput, result: compareResult,
               update: updateComparison, chooseA: chooseCapture, chooseB: chooseComparisonCapture, run: compare, feedback: compareFeedback }) : null));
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

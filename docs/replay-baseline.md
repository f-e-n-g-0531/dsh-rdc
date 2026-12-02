# 本地 RenderDoc 回放性能基线

仅在有可信真实抓帧、目标 GPU 和兼容 RenderDoc 环境的机器上运行。脚本复用 [GPU 夹具清单](gpu-fixtures.md)
及其证据判定，但直接运行当前源码、默认抽取两个用例，不替代已打包候选的完整 GPU 验收。

```powershell
$env:DSH_RDC_GPU_FIXTURES = 'C:\RdcFixtures\amd\manifest.json'
node scripts/replay-baseline.mjs AMD 3
# 也可显式选取清单中的用例 ID（最多四个）
node scripts/replay-baseline.mjs AMD 5 clean binding
```

需要 Node.js 22 或更高版本。按夹具文档配置 Python 后端，或配置绝对路径 `DSH_RDC_QRENDERDOC` 使用嵌入后端。
未配置可信 GPU 清单时，命令非零退出，不生成结果。默认取清单中第一个 `normal` 和第一个 `wrong-binding`，
每用例运行 1–5 次（默认 3）；每次启动新进程，不复用回放会话，不清操作系统或驱动缓存。
任一次回放未确认预期证据、观察到不匹配的 GPU 或降级回放时，命令非零退出，不输出成功基线。

成功时输出一份 JSON。除了每次样本，也提供最小值、中位数、最大值和样本数；缺失阶段不按 0 计。
`expectedEvidenceMs` 是从开始请求到验证夹具预期证据的耗时，包括诊断校验；不是流式首字节耗时。
成功 JSON 不含路径、用例 ID 或诊断明细，但抓帧及工作负载哈希可关联样本，分享前仍需确认范围；
失败标准错误可能包含环境或抓帧路径，请脱敏。比较时核对工作负载哈希、后端、版本、GPU 型号、驱动
及硬件状态；后两项和精确 GPU 型号需在本机另行记录。首次运行可能受缓存影响，不把各阶段相加当端到端耗时。

## `collectEvidence` 的计时字段

结果新增 `timings`，独立于诊断证据。成功报告直接给出 `schemaVersion: 1`、`transport`（`python` 或
`qrenderdoc`）、`host`、`phases`、`versions`（可含 `python` / `renderdoc`，缺失即未报告）。

| 字段 | 测量边界 |
| --- | --- |
| `host.totalMs` | 开始采集至返回前，含请求准备、进程、传输和解码。不含外部诊断。 |
| `host.processMs` | Node 开始启动子进程至观察进程关闭。包含启动、回放和 teardown，不是单独的启动时间。 |
| `host.reportDecodeMs` | Node UTF-8 解码、JSON 解析和报告主体校验。 |
| `phases.replayInit` | 外部 Python 载入 RenderDoc 模块和初始化回放。不单独计时 qrenderdoc 内部启动。 |
| `phases.open` | 本地打开捕获并创建控制器，或远程建立连接并打开远程捕获。 |
| `phases.eventSwitch` | `SetFrameEvent` 调用；不含 action 查找与随后 fatal 检查。 |
| `phases.readback` | `PixelHistory` 或 `GetTextureData` 调用。不把 API 内 GPU 工作、等待与传输拆开。 |
| `phases.decode` | 像素历史行转换，或纹理读回数据解码与统计。与 Node 报告解码不同。 |

每个出现的 `phases` 条目为 `{ calls, ms }`：同一报告内的调用次数及累计单调时钟耗时。
未执行、API 不支持或未单独计时的阶段不出现。Shader trace 的调试步骤未计为读回和解码。
这些不是 GPU 硬件计时，也不用于确定诊断置信度。没有夹具时只能验证合成测试和命令失败行为，不能报告实测基线。

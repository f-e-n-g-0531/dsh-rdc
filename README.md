# dsh-rdc

面向 DeepSeek Harness（DSH）的第三方插件：在对话中分析 RenderDoc 捕获文件（`.rdc`），可按像素、绘制、资源和画面取证，也可扫描浮点目标和查看像素着色器调试轨迹。面向 Windows x64；AMD、NVIDIA 分别做回放验收，不能以能打开捕获代替诊断通过。

## 在 DSH 中使用

1. 在 DSH 的「插件」中添加本地项目目录或候选 `.tgz`；当前包声明支持 DSH `0.2.3-alpha.2`。
2. 已安装 RenderDoc 时，可设置 `DSH_RDC_QRENDERDOC` 为 `qrenderdoc.exe` 的绝对路径，直接使用它内嵌的 Python。否则准备可 `import renderdoc` 的独立 Python：可用 `DSH_RDC_PYTHON` 指定解释器，用 `PYTHONPATH` 或 `DSH_RDC_RENDERDOC_DIR` 提供匹配模块。启动 DSH 的进程必须能继承对应配置。插件不下载、不注入、不修改捕获。
3. Windows 桌面可直接从左侧栏打开 **RDC 诊断**，选择可信的本地抓帧并启动 AI 诊断，不需要打开对话。设置页可配置 RenderDoc、PDB 与 Shader Cache；抓帧、图片、路径及原始符号不发送给模型。未指定现象时，诊断先定位最终呈现目标，再分段核对已知写入者，超时不会丢掉已取得的证据。诊断不按固定步数结束；没有可推进的新证据时收尾，也可手动停止。单次回放和模型请求仍受各自的资源保护。
4. 也可以把可信的 `.rdc` 放在当前工作区，再在对话中描述异常；插件工具为 `rdc_diagnose`。由于原生回放会加载 GPU 驱动，当前实现仅在已明确授权 `danger-full-access` 的 DSH 会话启动回放；其他权限模式会拒绝，不自动提权。仅分析可信捕获。`status` 可查询配置入口，但不代表回放探测通过。

| 路径 | 例子 | 可得到什么 |
| --- | --- | --- |
| `pixel` | “看 287 号绘制在目标 31 的 `(410,215)` 为什么变黑” | 像素历史：尝试写入、测试拒绝、着色器输出及目标前后值。可诊断非有限值、显式深度拒绝和后续覆盖；事件 ID 是关注点，`throughEventId` 才限制历史上界。 |
| `draw` | “排查 287 号绘制的几何与绑定” | 所选 draw 的参数、深度／模板与光栅状态（后端可提供时）、实际绑定及着色器后网格元数据；可对指定槽位比对预期资源。 |
| `resource` | “查资源 31 被哪些事件读写，绘制 287 实际绑的是不是它” | 资源描述、可观察的使用事件和绑定。在请求里明确给出 `binding`、`expectedResourceId` 及相应事件才判断绑错。 |
| `frame` | “检查这一帧有没有预期绘制，和正常抓帧对比” | 事件和输出线索，可按名称搜索及翻页；可检查明确指定的事件是否出现在完整清单、追踪指定中间资源的后续读取，也可用 `baseline` 做同类取证比较。未观察到读取只作为疑点。 |

结果给出证据与 `confirmed` / `suspected` / `insufficient` 置信级别。捕获内的事件、资源 ID 不跨抓帧对齐；对比时分别选定对应目标。首版不将最终像素值等同于着色器原始值，也不把资源记录缺失等同于未合成，不会根据单个调试步断言根因，也不做完整的自动 Pass 对齐。RenderDoc 后端缺少能力时会单独报告，不能据此判定无异常。

## 扫描、着色器轨迹与远程回放

- **扫描**：`mode: "scan"`。可以不填像素，按 `resourceId` 或 `eventId` 缩小到特定目标/事件，用 `maxEvents`、`maxTargets` 限定范围。默认各 32，上限各 128，总读回预算 64 MiB；当前测量普通单采样 1D/2D 浮点纹理（16/32 位分量）。结果区分已测快照、跳过项和覆盖限制。发现异常坐标后，用 `pixel` 查询历史。没有命中不等于整帧正常。
- **像素着色器轨迹**：`mode: "trace"`，指定 `eventId`、`x`、`y`，可选 `sample`、`primitive`。当前限目标机器上的 D3D11 回放。RenderDoc 调试器重建的轨迹不等于硬件执行日志。
- **远端回放**：只在受信任的隔离网络使用 RenderDoc Replay Server。由操作者配置 `DSH_RDC_REMOTE_HOST`（主机或 `host:port`）和 `DSH_RDC_REMOTE_CAPTURE`（远端机器上已存在的绝对 Windows `.rdc` 路径）。调用时指定 `replayTarget: "remote"`，不要传 `capture`。插件不上传文件、不浏览目录、不启动远端应用。建议指定 `vendor: "AMD"`；实际厂商不符、无法证实或降级时，插件拒绝继续取证。

## 测试与发布

| 操作 | 结果 |
| --- | --- |
| 普通分支推送、PR | 不自动触发。 |
| 在分支手动运行 **RDC Candidate CI** | 在 Windows 构建、运行 CPU 测试并检查候选包能否安装到隔离的 DSH 环境；不发布。 |
| 推送与 `package.json` 的版本一致的稳定标签 `vX.Y.Z` | 运行上述测试并上传 `.tgz` 和 SHA-256 校验文件；AMD 和 NVIDIA 真机使用同一包独立回放。 |
| 在默认分支手动运行 **Publish RDC Release** | 输入 `tag`、对应标签推送的 `candidate_run_id`，选择 `github-only` 或 `both`，并勾选 `publish`。仅在该次运行的安装测试和两项真机回放均成功、标签指向和包摘要匹配时发布。 |

正式发布复用已测试的包，不重新构建。`github-only` 只创建 GitHub Release；`both` 先发布公开 npm 包，核对其公开完整性，再创建 GitHub Release。候选 Artifact 保留 14 天；部分任务重跑不会补齐同一 attempt 的证据，需要重跑全部任务。已有 GitHub Release 不作为覆盖目标；若双渠道发布只完成 npm，请先核查 npm 与 GitHub 状态，再用同一候选补跑。

## 开发与验收

- `npm ci --ignore-scripts`，然后运行 `npm run build`、`npm test` 和 `python -B -m unittest discover -s replay`。CPU 测试覆盖工具契约、工作区边界、诊断规则和模拟回放协议，不需 GPU。
- `npm pack --ignore-scripts` 后，用 `scripts/ci/test-install.ps1 -PackagePath <tgz>` 在临时目录安装同一包，使用真实 Cordis/DSH 工具注册服务调用 `status`，不修改用户配置、不启动桌面 GUI。
- `scripts/ci/test-gpu.ps1 -Vendor AMD|NVIDIA -PackagePath <tgz>` 使用 Runner 本地配置的捕获样本，复核实际回放厂商及预期诊断。缺少驱动、样本、后端或断言时失败；样本配置见 [GPU 验收](docs/gpu-fixtures.md)。

## GitHub 仓库设置

- 建两个专用或可销毁的 Windows x64 自托管 Runner，分别贴 `rdc-amd`、`rdc-nvidia` 标签，预装匹配驱动、PowerShell 7，以及插件需要的 DSH、RenderDoc 回放环境。不要让不受信任的工作流或 PR 使用这些 Runner。
- 配置 `rdc-gpu` 环境，只允许受保护的稳定版本标签并设置人工审批；限制谁能创建、移动或删除版本标签。配置 `rdc-release` 环境，仅允许默认分支，按需增加人工审批。仓库环境规则与标签保护需在 GitHub 设置中另配，工作流不会自动创建保护。
- 只有 `both` 渠道需要在发布环境中配置 `NPM_AUTOMATION_TOKEN`，并确认 npm scope 有发布权限。

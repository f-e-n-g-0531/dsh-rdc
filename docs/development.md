# 开发与发布

普通用户请先看 [安装和使用](../README.md)。修改界面请看 [面板开发](../panel/README.md)。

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
- `scripts/ci/test-gpu.ps1 -Vendor AMD|NVIDIA -PackagePath <tgz>` 使用 Runner 本地配置的捕获样本，复核实际回放厂商及预期诊断。缺少驱动、样本、后端或断言时失败；样本配置见 [GPU 验收](gpu-fixtures.md)。
- 使用本机可信夹具运行 [回放性能基线](replay-baseline.md)，对比首条符合预期的证据耗时和分段计时；该入口不替代候选包真机门禁。
- 面板验收与工具安装冒烟分开：用本机可信抓帧检查资源链和双帧定点对照；模拟模型断连时，确认面板仍展示本机证据。软件回归不能替代真实 GPU 回放，也不表示桌面界面已实点通过。

## GitHub 仓库设置

- 建两个专用或可销毁的 Windows x64 自托管 Runner，分别贴 `rdc-amd`、`rdc-nvidia` 标签，预装匹配驱动、PowerShell 7，以及插件需要的 DSH、RenderDoc 回放环境。不要让不受信任的工作流或 PR 使用这些 Runner。
- 配置 `rdc-gpu` 环境，只允许受保护的稳定版本标签并设置人工审批；限制谁能创建、移动或删除版本标签。配置 `rdc-release` 环境，仅允许默认分支，按需增加人工审批。仓库环境规则与标签保护需在 GitHub 设置中另配，工作流不会自动创建保护。
- 只有 `both` 渠道需要在发布环境中配置 `NPM_AUTOMATION_TOKEN`，并确认 npm scope 有发布权限。

### 已发布 GitHub、尚未发布 npm 时

在默认分支手动运行 [Publish verified RDC release asset to npm](../.github/workflows/npm-asset.yml)，填写已发布的 `tag`、对应完整 `commit` 和附件的 `sha256`。流程检查标签、公开 Release 和归档摘要，使用仓库的 `NPM_AUTOMATION_TOKEN` 发布原附件；不会重打包或重建 Release。此补发流程不证明通过了 GPU 验收。

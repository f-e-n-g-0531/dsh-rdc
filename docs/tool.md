# 对话工具 `rdc_diagnose`

在 DSH 对话中使用时，把可信的抓帧放在当前工作区。原生回放要求明确授权 `danger-full-access`，其他模式不会启动回放。`status` 仅查看入口配置，不证明回放成功。

本地后端可通过 `DSH_RDC_QRENDERDOC` 指定 RenderDoc 可执行文件；也可用 `DSH_RDC_PYTHON` 指定能导入 RenderDoc 模块的 Python，再用 `PYTHONPATH` 或 `DSH_RDC_RENDERDOC_DIR` 指定模块目录。DSH 进程必须继承相应配置。

| 路径 | 例子 | 可得到什么 |
| --- | --- | --- |
| `pixel` | “看 287 号绘制在目标 31 的 `(410,215)` 为什么变黑” | 像素历史：尝试写入、测试拒绝、着色器输出及目标前后值。可诊断非有限值、显式深度拒绝和后续覆盖；事件 ID 是关注点，`throughEventId` 才限制历史上界。 |
| `draw` | “排查 287 号绘制的几何与绑定” | 所选 draw 的参数、深度／模板与光栅状态（后端可提供时）、实际绑定及着色器后网格元数据；可对指定槽位比对预期资源。 |
| `resource` | “查资源 31 被哪些事件读写，绘制 287 实际绑的是不是它” | 资源描述、可观察的使用事件和绑定。在请求里明确给出 `binding`、`expectedResourceId` 及相应事件才判断绑错。 |
| `frame` | “检查这一帧有没有预期绘制，和正常抓帧对比” | 事件和输出线索，可按名称搜索及翻页；可检查明确指定的事件是否出现在完整清单、追踪指定中间资源的后续读取，也可用 `baseline` 做同类取证比较。未观察到读取只作为疑点。 |


## 扫描、着色器轨迹与远程回放

- **扫描**：`mode: "scan"`。可以不填像素，按 `resourceId` 或 `eventId` 缩小到特定目标/事件，用 `maxEvents`、`maxTargets` 限定范围。默认各 32，上限各 128，总读回预算 64 MiB；当前测量普通单采样 1D/2D 浮点纹理（16/32 位分量）。结果区分已测快照、跳过项和覆盖限制。发现异常坐标后，用 `pixel` 查询历史。没有命中不等于整帧正常。
- **像素着色器轨迹**：`mode: "trace"`，指定 `eventId`、`x`、`y`，可选 `sample`、`primitive`。当前限目标机器上的 D3D11 回放。RenderDoc 调试器重建的轨迹不等于硬件执行日志。
- **远端回放**：只在受信任的隔离网络使用 RenderDoc Replay Server。由操作者配置 `DSH_RDC_REMOTE_HOST`（主机或 `host:port`）和 `DSH_RDC_REMOTE_CAPTURE`（远端机器上已存在的绝对 Windows `.rdc` 路径）。调用时指定 `replayTarget: "remote"`，不要传 `capture`。插件不上传文件、不浏览目录、不启动远端应用。建议指定 `vendor: "AMD"`；实际厂商不符、无法证实或降级时，插件拒绝继续取证。

事件与资源 ID 只在单份抓帧内有效。对比两份抓帧时，分别提供可对应的事件、资源和像素坐标。

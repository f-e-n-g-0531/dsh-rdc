# RDC 诊断

在 DeepSeek Harness（DSH）里打开 RenderDoc 抓帧（`.rdc`），排查黑屏、颜色异常或 NaN／Inf。报告先给结论和最终回放画面，再列出可核对的绘制、Shader、纹理及像素证据。

## 安装

需要 **Windows x64**、**DSH `0.2.3-alpha.2`** 和已安装的 **RenderDoc**。

### 方式一：从 npm 安装（推荐）

1. 打开 DSH 的「插件」页，选择添加插件。
2. 输入 `@feng0531/dsh-rdc`，安装并启用。版本可在 [npm 包页面](https://www.npmjs.com/package/@feng0531/dsh-rdc)查看。

也可在 PowerShell 中安装到 DSH 桌面配置档，再到「插件」页确认已启用：

```powershell
dsh plugin --profile desktop add "@feng0531/dsh-rdc@latest"
```

### 方式二：导入 GitHub 安装包

1. 打开 [最新 GitHub Release](https://github.com/f-e-n-g-0531/dsh-rdc/releases/latest)，在 **Assets**（附件）里下载 `feng0531-dsh-rdc-<版本号>.tgz`。不要下载 `Source code` 压缩包，也不要解压 `.tgz`。
2. 回到 DSH 的「插件」页，选择本地文件，导入刚才下载的 `.tgz` 并启用。

### 安装后

打开 DSH 左侧栏的 **RDC 诊断**。若面板没找到 RenderDoc，点右上方「设置」，选择已安装的 `qrenderdoc.exe`，再返回诊断页面。

## 开始排查

1. 选择一份可信的本机 `.rdc`。不需要新建对话或切换工作区。
2. 可选填异常现象。知道出问题的事件编号（EID）或像素坐标时，写进去，例如「EID 287，像素 (410,215) 变黑」。
3. 点击 **开始 AI 诊断**。没填现象时，诊断先从最终呈现目标往前找写入者；单步取证失败或超时不会丢掉已有证据。
4. 先看结论和回放显卡。展开「取证记录」可以看每步输入和输出；受支持的纹理绑定可在本机预览。报告末尾的排查提示词可复制使用。

### PDB 和 Shader Cache 可不填

有符号或缓存时，可在「设置」中选择文件或目录。诊断会在本机核对可配对的模块与符号、抓帧是否录有调用栈，并检查支持的缓存归档。本地符号配对不代表已匹配到现场模块，缓存条目也不代表已匹配 Shader 变体。未录调用栈时，不能仅靠 PDB 还原引擎调用函数。

### 读报告时注意

- **未定位不等于没有故障。** 看清哪些事件和目标实际被检查，哪些跳过或超时。
- **看实际回放显卡。** 在 NVIDIA 上没复现，不能排除 AMD 上的问题。最终回放画面也不等于故障卡现场。
- **抓帧、图片、路径和原始符号留在本机。** AI 诊断会把精简证据和你填写的现象发送给 DSH 配置的默认模型；请勿输入机密内容。

## 进阶

- [对话工具和远程回放](docs/tool.md)
- [开发、测试与发布](docs/development.md)
- [AMD／NVIDIA 真机验收配置](docs/gpu-fixtures.md)

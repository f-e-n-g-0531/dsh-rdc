# GPU 回放验收夹具

AMD 和 NVIDIA runner 分别在本机配置 `DSH_RDC_GPU_FIXTURES`，指向各自的 UTF-8 JSON 清单。
清单和可信的真实 `.rdc` 文件由 runner 提供，不随 npm 包发布。清单缺失、必测用例缺失、回放失败、
实际 GPU 厂商不匹配或 RenderDoc 报告降级回放，都会使对应的验收失败。

Runner 需要 PowerShell 7、Node.js 22 或更高版本、npm，以及可导入 `renderdoc` 模块的
匹配 Python 环境。必要时用 `DSH_RDC_PYTHON` 指定解释器，用 `DSH_RDC_RENDERDOC_DIR`
指定 RenderDoc 模块目录。夹具需使用支持 Pixel History 的图形 API 和驱动。

本验收是在有对应显卡和可信夹具的机器上独立运行的可选检查。GitHub 候选 CI 不运行真机回放；未运行时不能视为通过。

## 清单格式

下面是格式示例，文件名、事件、资源和坐标均为占位值，不代表已采集或验证的夹具。
`vendor` 必须与 runner 的 `AMD` 或 `NVIDIA` 匹配。`id` 在清单内唯一，使用字母、数字、
下划线、点或连字符。所有 `capture` 路径相对清单所在目录，解析后不得越出该目录。

```json
{
  "schemaVersion": 1,
  "vendor": "AMD",
  "cases": [
    {
      "id": "non-finite", "expect": "pixel-non-finite",
      "input": {"capture": "captures/non-finite.rdc", "mode": "pixel", "eventId": 12, "x": 4, "y": 5, "resourceId": "100"}
    },
    {
      "id": "depth", "expect": "pixel-depth-rejected",
      "input": {"capture": "captures/depth.rdc", "mode": "pixel", "eventId": 15, "x": 4, "y": 5, "resourceId": "101"}
    },
    {
      "id": "overwrite", "expect": "pixel-overwrite",
      "input": {"capture": "captures/overwrite.rdc", "mode": "pixel", "eventId": 18, "throughEventId": 25, "x": 4, "y": 5, "resourceId": "102"}
    },
    {
      "id": "binding", "expect": "wrong-binding",
      "input": {"capture": "captures/binding.rdc", "mode": "draw", "eventId": 21, "expectedResourceId": "103", "binding": {"kind": "colorTarget", "slot": 0}}
    },
    {
      "id": "clean", "expect": "normal",
      "input": {"capture": "captures/clean.rdc", "mode": "pixel", "eventId": 30, "x": 4, "y": 5, "resourceId": "104"}
    }
  ]
}
```

- 四个异常用例各至少一个，且必须出现对应的 `confirmed` 诊断。覆写用例必须回放到选定 draw 之后：
  指定更大的 `throughEventId`，或指定 `resourceId` 且不设 `throughEventId`。
- 正常用例至少一个：选定事件必须有完整像素历史、深度等测试明确通过且写入前后的有限颜色值确实变化；
  不能出现 `confirmed` 或 `suspected` 诊断。空历史不算正常。
- 可选 `intermediate-read-not-observed`：使用 `mode: "frame"` 和目标 `resourceId`，
  期待 `suspected` 诊断。其含义仅为完整的资源使用列表中未观察到写入之后的已识别读取，
  不能证明该中间目标未合成。没有实测夹具时不要把此用例列入清单。

## 可选：业务 NaN 的同点对照

在 AMD 和 NVIDIA 的本地清单中各加一个 `business-nan-contrast` 用例。它不能替代任一必测用例；
不配置时，原有验收不变，但也不能宣称完成了业务 NaN 对照。下面仅演示格式，值均为占位：

```json
{
  "id": "vendor-contrast",
  "expect": "business-nan-contrast",
  "input": {
    "capture": "captures/contrast.rdc", "mode": "pixel",
    "eventId": 42, "throughEventId": 42, "resourceId": "100",
    "x": 4, "y": 5, "mip": 0, "slice": 0, "sample": 0
  },
  "contrast": {
    "captureSha256": "0000000000000000000000000000000000000000000000000000000000000000",
    "fragmentIndex": 0, "field": "shader", "index": 0
  }
}
```

- 两边使用同一个候选 tarball、字节相同的抓帧（`captureSha256` 可用 `Get-FileHash -Algorithm SHA256` 计算），
  并填写完全相同的事件、资源、像素、子资源及片元通道选择。`throughEventId` 必须等于 `eventId`。
  `field` 可用 `before`、`shader` 或 `after`；`index` 是回放证据数组中的零基下标（0–3），
  不是固定的 RGBA 枚举。运行期间不要替换抓帧文件。
- 两侧都必须使用所声明厂商的实际非降级适配器，且有完整像素历史，能在选定事件和片元唯一读到该通道。
  AMD 必须在回放证据中读到 `NaN`（无穷不算），还须有匹配该事件、片元、字段及下标的
  `confirmed pixel-non-finite` 诊断。NVIDIA 必须读到实际有限数值，且不能把该通道确认为非有限；
  只没有 NaN 诊断、其他位置有限、证据缺失或历史不完整均不算通过。
- 单个 runner 只能验收本侧。只有同一候选的两侧运行均成功，且两条对应的 `PASS` 有相同的
  `contrast-pair` 指纹（AMD `observed=NaN`、NVIDIA `observed=finite`），才算完成同点对照。
  指纹绑定候选 tarball、抓帧内容及选择位置，不要求本地路径或用例 ID 相同。使用不含业务信息的 ID，
  不要提交私有清单、抓帧或回放明细。同点差异只说明回放观测不同，不足以归因于驱动。

## 在 runner 上复现

```powershell
$env:DSH_RDC_GPU_FIXTURES = 'C:\RdcFixtures\amd\manifest.json'
./scripts/ci/test-gpu.ps1 -Vendor AMD -PackagePath 'C:\Candidate\feng0531-dsh-rdc-0.1.0.tgz'
```

脚本把指定 tarball 安装到独立的临时 npm 项目，核对安装记录的 SHA-512 后调用其公开回放、诊断接口。
仅内部接口或模拟数据测试通过，不等同于这一真实 GPU 验收通过。

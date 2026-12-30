# Spanmatch

**把模型得分还原到每一处标注。** Spanmatch 是一个用 MoonBit 编写的区间评测库。它给每条预测寻找至多一条对应的参考，列出漏报、多报和模型升级后发生变化的具体位置。

[在线工作台](https://huangzy1204.github.io/spanmatch/) · [分词实测](https://huangzy1204.github.io/spanmatch/#study) · [离线版](https://github.com/huangzy1204/spanmatch/releases/tag/v0.2.0) · [Mooncakes](https://mooncakes.io/docs/huangzy1204/spanmatch) · [English](README.en.md) · [更新记录](CHANGELOG.md)

## 先看一条同分的错例

“请把车停在长江大桥南入口。” 按[示例的参考切分](example/segmentation-input.tsv)，Jieba 和 PKUSEG 的 F1 都为 84.21%。换成 PKUSEG 后，“长江”和“大桥”分开了，“南”和“入口”却被合并。下游系统如果依赖方向词，就值得检查这一次变化。

| 来源 | 这段文字的切分 |
|---|---|
| 参考 | 长江 / 大桥 / 南 / 入口 |
| Jieba | **长江大桥** / 南 / 入口 |
| PKUSEG | 长江 / 大桥 / **南入口** |

这是 24 句原创示例中的 C05，两边都使用了实际模型输出。另在 500 句公开中文测试集上，Jieba 的 F1 为 79.89%，PKUSEG 为 80.97%。81 句得分相同，其中 24 句命中的词不同。按句重采样得到的差值区间包含零。两组材料独立统计，详见[模型版本、数据来源和复现步骤](docs/segmenters.md)。

[![在分词实测页按句查看两版模型的变化](docs/images/study.png)](https://huangzy1204.github.io/spanmatch/#study)

## 一分钟运行

安装 [MoonBit 工具链](https://www.moonbitlang.com/download/)，要求 `moonc` 1.0.0-rc3 或更高。无需克隆仓库即可用 `moonx` 从正式包运行示例。

```sh
moonx huangzy1204/spanmatch/examples/quickstart@0.2.0
```

```text
引文核对 · 命中 1，原文未找到 1
脱敏检查 · 漏遮 1 个位置，误遮 1 个位置
实体配对 · 严格命中 1，50% 门槛命中 2
模型对比 · F1 持平，新命中 1，丢失 1
```

或者从源码运行[同一个示例](examples/quickstart/main.mbt)。

```sh
git clone https://github.com/huangzy1204/spanmatch.git
cd spanmatch
moon run examples/quickstart
```

## 选择入口

| 任务 | 浏览器 | 库或命令行 |
|---|---|---|
| 核对区间，找出 F1 改变的阈值 | [区间配对](https://huangzy1204.github.io/spanmatch/#spans) | `evaluate`、`threshold_curve` |
| 在长文中定位引文和重复引用 | [引文核对](https://huangzy1204.github.io/spanmatch/#evidence) | `check_evidence`、`QuoteSet` |
| 仅用坐标找出漏遮与误遮范围 | [脱敏检查](https://huangzy1204.github.io/spanmatch/#redaction) | `audit_redaction`、`masked_text` |
| 搜索退步样本和总分持平的变化 | [模型对比](https://huangzy1204.github.io/spanmatch/#compare) | `compare_models`、`comparison_curve`、`paired_bootstrap` |
| 比较 BIO、BIOES 或 BILOU 实体 | [实体识别](https://huangzy1204.github.io/spanmatch/#tags) | `parse_conll`、`--conll` |
| 导入标注工具的导出文件 | [标注导入](https://huangzy1204.github.io/spanmatch/#imports) | [Doccano 和 Label Studio](docs/imports.md) |
| 查看分词器实测结果 | [分词实测](https://huangzy1204.github.io/spanmatch/#study) | [统计表](example/segmenter-scores.tsv) · [复现脚本](tools/compare_segmenters.py) |

打开工作台的「区间配对」，把错位配对样例的阈值从 40% 调到 40.01%，命中数会从 2 降到 1。点明细行或曲线下的分界值可以查看原因。图表使用 MoonBit 计算的精确变化点。点击「编辑标注」，选中原文后可直接加入参考或预测，表情和中文都按码点换算。

页面在本地评分，可从侧栏或手机的帮助菜单下载单文件离线版。「JSON」保存结构化结果，「导出报告」生成无需脚本的 HTML，可在浏览器中打印成 PDF。区间配对的 JSON 包含原文，其他结果也可能保留标签和文档 ID。请在分享前检查。

## 在自己的 MoonBit 项目里安装

现有项目只需在模块根目录运行最后一行。要从空目录开始，可以完整执行下面三行。

```sh
moon new --user example --name review review
cd review
moon add huangzy1204/spanmatch@0.2.0
```

把示例项目的 `cmd/main/moon.pkg` 替换为以下内容。已有项目可以只合并 import 中的依赖项。

```moonbit
import {
  "huangzy1204/spanmatch",
}

pkgtype(kind: "executable")
```

在 `cmd/main/main.mbt` 中调用库函数。下面的例子给第二个“可以”加上前文限定。

```moonbit
///|
fn main {
  let found = @spanmatch.locate("甲说可以。乙说可以。", "可以", prefix="乙说")
  for r in found.ranges {
    println("[\{r.start}, \{r.stop})")
  }
}
```

运行 `moon run cmd/main`，应只输出 `[7, 9)`。计数从 0 开始，范围不包括终点。通过 [Mooncakes](https://mooncakes.io/docs/huangzy1204/spanmatch) 查看完整的库文档。

以下涉及 `tools/`、`demo/`、`example/` 的命令均在 Spanmatch 源码仓库根目录执行。

## 命令行与批量处理

在源码根目录运行。Native 后端需要 C 工具链。文件使用 UTF-8，省略文件路径则读标准输入。

```sh
moon run cmd/spanmatch --target native -- --help
moon run cmd/spanmatch --target native -- example/input.json
moon run cmd/spanmatch --target native -- --jsonl example/checks.jsonl
moon run cmd/spanmatch --target native -- --conll BIO example/locations.conll
moon run cmd/spanmatch --target native -- --doccano example/doccano-gold.jsonl example/doccano-predicted.jsonl
moon run cmd/spanmatch --target native -- --label-studio example/label-studio.json
moon run cmd/spanmatch --target native -- example/segmentation.json
moon run cmd/spanmatch --target native -- example/curve.json
```

[输入格式与错误处理](docs/guide.md)说明 JSON、JSONL、引文、区间和模型比较的约定。[导入指南](docs/imports.md)包含跨文件对齐、单位选择和常见报错。

## 坐标与配对规则

区间采用左闭右开形式，起点从 0 开始。两侧使用不同的单位时，可先借助 `text_document` 对齐。

```moonbit
fn example() -> Double raise @spanmatch.SpanError {
  let s = @spanmatch.text_document(
    "mixed", "粤🙂文",
    gold=[{start:3, stop:7, label:"表情"}],
    predicted=[{start:1, stop:3, label:"表情"}],
    gold_unit=Utf8, predicted_unit=Utf16,
  )
  @spanmatch.evaluate([s]).micro.f1()
}
```

“粤🙂文”里 UTF-8 字节 [3,7) 与 UTF-16 单位 [1,3) 都指向同一个表情。函数应返回 1。区间不能截断字符。程序不会自动把组合字符或空白正规化。

在同一文档、同一标签下，先最大化一对一命中数，再最大化交并比之和。每条候选边的交并比权重向下取整到百万分之一，门槛判断则直接使用 64 位整数比较。重新排列相同的预测不会产生虚假的新命中或丢失。重叠配对可能有多个同等最优解，单个区间的归因需要结合具体内容解释。

## 构建与测试

评分库只依赖 MoonBit 标准库。完整检查另需 Node.js 22 或 24、Python 3.9+ 与 C 工具链。真实模型复现单独使用 Python 3.12 环境。

```sh
moon check --target all --deny-warn
moon build --target all --release --deny-warn
moon test --target all --deny-warn
moon test --target all --release --deny-warn
node demo/build.mjs
python3 tools/test_package.py
```

生成的 `demo/index.html` 可直接打开。macOS 和 Linux 可运行 `bash tools/verify.sh` 复核四个目标、示例、命令行和差分测试。[主工作流](https://github.com/huangzy1204/spanmatch/actions/workflows/stable_check.yml)还会核对格式、接口与独立项目安装，[网页工作流](https://github.com/huangzy1204/spanmatch/actions/workflows/pages.yml)测试交互、导出和部署文件一致性。

- [最优配对测试](tools/compare.mjs)独立枚举 32,240 个小规模组合，同时检查阈值曲线。
- [顺序测试](tools/test-order.mjs)在 6 种门槛、两种参考顺序下检查 211,680 组对照。
- [性能复现](docs/performance.md)和[树库版本验证](docs/corpus.md)分别记录运行成本与跨版本标注差异。
- [接口清单](pkg.generated.mbti)由 `moon info` 生成。浏览器及命令行检验方式见[使用指南](docs/guide.md)。

## 许可和来源

[Apache-2.0](LICENSE) · [上游声明](NOTICE)。代码、测试和文档使用 OpenAI Codex 辅助开发。项目由 `moon new` 初始化，评分实现与示例为本项目编写。浏览器内嵌编译后的 MoonBit 代码和 [moonbitlang/core](https://github.com/moonbitlang/core) 声明。可选模型与语料的来源见[实验文档](docs/segmenters.md)，权重和语料正文不随包发布。

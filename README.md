# Spanmatch

一段回答引了两次相同的原文，能算两次命中吗？模型升级后 F1 没变，原本能找到的人名还在吗？

Spanmatch 是用 MoonBit 编写的区间标注评测库。它把每个预测最多配给一条参考标注，列出命中、漏报和多报的具体位置。可以用它核对长文引文、检查脱敏覆盖、比较两版模型，也可以直接评测实体识别的 BIO、BIOES 和 BILOU 标签。

[在线试用](https://huangzy1204.github.io/spanmatch/) · [Mooncakes](https://mooncakes.io/docs/huangzy1204/spanmatch) · [接口清单](https://github.com/huangzy1204/spanmatch/blob/main/pkg.generated.mbti) · [持续集成](https://github.com/huangzy1204/spanmatch/actions/workflows/stable_check.yml) · [中文树库验证](https://github.com/huangzy1204/spanmatch/blob/main/docs/corpus.md)

## 一分钟跑通

安装 [MoonBit 工具链](https://www.moonbitlang.com/download/)，要求 `moonc` 1.0.0-rc3 或更高。下面的示例只使用标准库，直接运行即可。

```sh
git clone https://github.com/huangzy1204/spanmatch.git
cd spanmatch
moon run examples/quickstart
```

```text
引文核对 · 命中 1，原文未找到 1
脱敏检查 · 漏遮 1 个位置，误遮 1 个位置
实体配对 · 严格命中 1，50% 门槛命中 2
模型对比 · F1 持平，新命中 1，丢失 1
```

[示例代码](examples/quickstart/main.mbt)用“小林去广州”演示最后两行。模型 A 找到“小林”，只标出“广州”的第一个字。模型 B 恰好相反。严格匹配时两者的 F1 都是 0.5，逐项对照能看到地点标对了、人名却漏了。

## 在自己的 MoonBit 项目里安装

现有项目只需在模块根目录运行最后一行。要从空目录开始，可以完整执行下面三行。

```sh
moon new --user example --name review review
cd review
moon add huangzy1204/spanmatch@0.1.0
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

## 离线试用

本地构建后打开 `demo/index.html`。也可打开[在线演示](https://huangzy1204.github.io/spanmatch/)，在页脚下载单文件离线版。页面已嵌入本项目编译的MoonBit评分函数，打开后在本机计算。选择「错位配对」，把门槛从40%改为41%，命中数会从2变为1。点击明细行可高亮对应区间。「编辑样例」可以输入自己的文字和区间。「导出报告」会把输入文字和结果保存在本机JSON文件中，请妥善保管。「区间配对」页每侧至多40条，最多80个Unicode码点。库本身不设置这个演示上限。

克隆源码后，若缺少生成的演示页，执行下方的构建命令。示例界面使用JavaScript，独立验证工具使用JavaScript和Python，评分代码仅依赖MoonBit标准库。

## 本地构建与测试

使用[官方工具链](https://www.moonbitlang.com/download/)与Node.js 22或24。要求moonc 1.0.0-rc3或更高版本。本地验证使用moon 0.1.20261218、moonc 1.0.0-rc3+59b6157b9和Node 24.17.0。Native编译需要C工具链。项目根目录没有外部包依赖。

```sh
moon check --deny-warn
moon test --deny-warn
moon run cmd/main
moon run cmd/main -- "$(cat example/input.json)"
moon build --target js --release
node demo/build.mjs
node tools/compare.mjs
node tools/bench.mjs
```

macOS或Linux可运行 `bash tools/verify.sh` 一次检查四种后端、运行调试与发布测试、示例与差分测试，并重建演示页。图形页面无需网络或服务器。另用 `python3 tools/test_package.py` 检查发布包，脚本在临时工作区内用独立模块运行这里的安装示例。加上 `--registry` 则从公共注册表下载，额外核对 `moonx` 输出。使用Python 3.9或以上版本。

## 原生命令行

只需要MoonBit和本机C工具链。先执行 `moon run cmd/spanmatch --target native -- --help`。不带路径或路径为 `-` 时从标准输入读取。文件使用UTF-8。

```sh
moon run cmd/spanmatch --target native -- example/input.json
moon run cmd/spanmatch --target native -- --conll BIO example/locations.conll
moon run cmd/spanmatch --target native -- --conll BIO --threshold-bps 5000 example/locations.conll
moon run cmd/spanmatch --target native -- --jsonl example/checks.jsonl
```

按上面四条命令依次运行，预计命中2处、1处、2处，最后输出三条带行号的独立结果。用 `--example` 打印示例请求。`--pretty` 用于单个JSON或CoNLL。`--jsonl --fail-fast` 遇到首条错误停止，默认逐行继续。直接运行原生二进制时成功退出码为0、数据错误为1、用法错误、空输入或文件读取失败为2。

CoNLL行以空格或制表符分列，**最后两列**依次为参考和预测标签。空行或 `-DOCSTART-` 分句。示例中“小林”已准确匹配，“广”只覆盖“广州”的一半。只有按50%门槛放宽时，第二个实体也能命中。报告中的文档ID是句首的物理行号，未知标签和未闭合的实体会给出出错侧和行号。该模式在内存中汇总一份多句语料，超大独立请求请选用流式JSONL。

## 为什么不能先挑最像的一对

原文“广州图书馆东门入口”，四段的标签都是“地点”。若门槛为40%，只按重合度从大到小选择，会先配G1与P1，剩下的G2与P2完全不重叠。

| 参考区间 | P1 广州图书馆东门入口 | P2 广州 |
|---|---:|---:|
| G1 广州图书馆 | 5/9 | 2/5 |
| G2 东门入口 | 4/9 | 0 |

全局选择G1与P2、G2与P1能命中两处。门槛升至41%后，2/5不再达标。这组输入和预期结果见 `example/input.json` 与 `example/report.json`。

## 混合坐标和计分规则

使用 `text_document` 可让标注端和预测端保留不同的下标单位。下面是一个可放入调用方包中的函数。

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

UTF-8中的字节范围[3,7)和浏览器UTF-16范围[1,3)都指向同一个表情。`text_document`先把两个范围转换到Unicode码点坐标，再比较边界。若需要保留原始字节、毫秒、视频帧或词元为计量单位，可直接构建 `Document`，同一文档内两侧须使用同一单位。JSON的区间模式只接收统一坐标。

- `evaluate(documents, threshold_bps=10000)` 默认只认完全重合。门槛是0至10000的整数，4000表示40%。设为0时仍要求有正长度的交集。
- `TextIndex::new(text)` 建立偏移表。`convert` 和 `translate` 拒绝落在UTF-8字符内部或UTF-16代理对中间的下标。没有自动正规化，组合字符按码点计数。
- `evaluate_json(input)` 接收 `threshold_bps` 和 `documents`，后者的元素包含 `id`、`size`、`gold`、`predicted`。每个区间都需提供整数 `start`、`stop` 和非空白 `label`。标签大小写敏感，文档ID唯一，区间满足0 ≤ start < stop ≤ size。坐标为有符号32位整数。命令行单参数适合小样例，长语料请直接调用库函数。
- 成功返回 `ok=true` 和 `report`。明细中的索引从0开始，对应输入顺序。失败返回 `ok=false` 和错误信息。区间校验错误会有 `detail` 数组。轻量入口 `cmd/main` 处理无效请求时退出码为2。程序不修改调用方传入的区间列表。
- 每条参考和预测最多使用一次。TP为配对数，FP为多报数，FN为漏报数。精确率、召回率、F1的分母为零时取零。微平均先合并计数，宏平均对两侧出现过的标签逐类计算F1后取算术平均。两侧全空时宏平均也取零。

## 实现和边界

严格匹配用（标签、起点、终点）索引预测下标，按输入顺序消费，期望线性时间。宽松匹配先在参考侧和预测侧分别合并相同的三元组，记录每组的原始下标和数量。按标签和区间起点扫描，只比较仍可能相交的异侧组。用64位整数计算交集长度 × 10000 和并集长度 × 门槛，比较时没有舍入。

配对先最大化命中数，再最大化交并比之和。每条边的权重取交并比乘一百万后向下取整的值。候选图按连通分量求解，孤立边可以直接配对。其他分量用最短增广路寻找新配对，允许撤销旧配对。没有重复的分量只需记录已配对的反向边。有重复的分量按数量设置容量，一次可以沿同一条路送出多个单位。最后展开到原始下标，多出来的重复预测仍算多报。出现同分方案时按固定顺序搜索。

设 n 为两侧区间总数，u 为两侧各自去重后的组数之和，k 为同标签相交的异侧组对数。分组与生成候选的期望开销为 O(n + u log u + k)，另需邻接表排序、增广和结果排序。所有区间各不相同且彼此相交时，候选图仍可能达到平方规模。大批相互独立的文档应分开传入。[性能测量和复现](docs/performance.md)列出了重复区间、稠密区间和长文引文的对照实验。

## 源码导航

| 目标 | 入口 |
|---|---|
| 了解数据类型和分数 | [spanmatch.mbt](spanmatch.mbt)、[evaluate.mbt](evaluate.mbt)、[生成的接口](pkg.generated.mbti) |
| 跟踪候选、配对与重复预测 | [candidate.mbt](candidate.mbt)、[assignment.mbt](assignment.mbt)、[unit_paths.mbt](unit_paths.mbt) |
| 核对引文和偏移 | [offsets.mbt](offsets.mbt)、[anchors.mbt](anchors.mbt)、[quote_set.mbt](quote_set.mbt)、[evidence.mbt](evidence.mbt) |
| 复核脱敏和模型差异 | [coverage.mbt](coverage.mbt)、[paired.mbt](paired.mbt)、[resample.mbt](resample.mbt) |
| 处理实体标注与外部输入 | [tags.mbt](tags.mbt)、[conll.mbt](conll.mbt)、[wire.mbt](wire.mbt)、[命令行](cmd/spanmatch/main.mbt) |

## 验证和来源

`tools/compare.mjs` 使用独立的枚举程序逐一试配小规模样本，只复用JSON接口。同时验证最优命中数、权重总和、单边唯一性、漏报和多报集合。`tools/bench.mjs` 提供稀疏、重复和稠密三个合成输入。测试结果不代表真实语料上模型的精度。可用以下命令单独查看根包的测试覆盖情况。

```sh
moon coverage clean
moon test --enable-coverage
moon coverage report -f full_summary -p huangzy1204/spanmatch
```

评分算法、合成示例、测试与页面为本项目编写，开发过程中使用了OpenAI Codex生成和迭代代码。工程由 `moon new` 初始化，CI基于其默认模板调整。MoonBit标准库来自 [moonbitlang/core](https://github.com/moonbitlang/core)，采用Apache-2.0。开源许可和上游声明见 `LICENSE`、`NOTICE`。演示页生成时一并嵌入。

[中文树库复核](docs/corpus.md)使用同一批500句话的三个标注版本。复现实验会先核实原文，再比较每个参考区间的去向，并用Python独立复核。两处分词发生变化的句子仍然可以按字符区间比较。

## 逐字定位引文

`locate("甲说可以。乙说可以。", "可以", prefix="乙说")` 只返回第二个“可以”的范围，前后文参与判别但不计入引文本身。`count` 是包括相互重叠候选在内的精确总数，`ranges` 最多保留 `limit` 条，默认16条。空引文没有候选。单条查询用KMP扫描，时间随文本和查询长度线性增长。不合并空格、不替换标点，也不把第一处出现自动认定为正确答案。

## 长文问答的引文核对

`check_evidence(text, gold, claims, threshold_bps=10000)` 对原文中的字符区间进行统计，不评判答案语义。每条模型引文由原句、标签、前文和后文四项组成，缺少上下文时填空串。单条查询使用KMP。多条查询时，自动把上下文和引文建成一棵前缀树，使用Aho-Corasick算法一次扫描定位所有引文。

只有唯一定位且通过一对一配对的引用才得分。报告保留九种状态，区分完全或部分命中、原文未找到、重复原文无法定位、重复预测、标签错误、重合度不足、与另一预测竞争及无关片段。未能定位的预测仍计入多报，避免只给“能找到”的引文打分。每条最多返回八个候选位置和实际总数。拒绝项的参考位置仅供定位，不增加分数。

若要把相同的一组引用用于不同文档，可用 `QuoteSet::new(claims)` 编译一次，再调用 `find(text, limit=8)`。每个查询独立返回准确的出现总数和最早的若干个位置，顺序与输入一致。设 `limit=0` 只计数。重叠出现的片段也会计入。同一个完整字符串可以有不同的前文和后文分界，返回的坐标只包含引文本身。

在每个字符结束处只记录最长匹配状态，随后逆序沿失败链接合并计数及最早的几个位置。这样即使有很多嵌套的引文，也不必把全部匹配位置展开。用 `node tools/bench-quotes.mjs` 测试10万码点中的1、16、128和512条引文，另可传入旧版可信构建的webapi.js路径，在测量时逐字节对照输出。

## 接入BIO、BIOES与BILOU标注

[实体样例](example/entities.json)把“小、林、去、广、州”看作五个词元。参考标签和预测标签都找到了“小林”，但预测只标了“广”。严格匹配给出1次命中、1次多报、1次漏报。把门槛设为5000时，“广”与“广州”的交并比恰好达到50%，两个实体都能配对。这里按实体而非每个词元计分。

- `decode_tags` 将标签还原为半开区间。BIO采用IOB2约定，每个实体从B开始。BIOES以S表示单词元实体，以E结束多词元实体。BILOU对应U、L。
- `encode_tags` 支持无序输入，拒绝扁平标签无法无损表示的重叠或重复实体。标签名可含连字符，解析只拆分第一个连字符。
- `TaggedDocument::to_document` 要求两侧使用相同分词和相同长度。遇到孤立I、类别切换不合法、缺少终止标签等错误，返回出错侧和位置，不自行修复。
- `project_tokens` 用分词器提供的位置表把词元范围转换到字符、字节等坐标。位置表必须有序、非空跨度且互不重叠。跨词元实体保留其间的空白。

## 脱敏覆盖检查

给 `audit_redaction(size, expected, actual)` 传入需遮盖区间和实际遮盖区间。先分别合并重叠及相邻部分，再计算应遮未遮、遮盖过度、正确覆盖的精确位置。指标按位置数计算，重复区间不会重复计分。时间复杂度主要来自排序，空间与区间数有关，无需创建与全文长度相同的掩码。范围报告不携带正文或标签。

`masked_text(text, ranges)` 按码点生成本地预览。它只处理传入的范围，不会自动发现敏感信息。展示预览前，建议将参考范围与实际范围同时遮住，避免直接显示漏遮的字符。只提供坐标也可以完成检查。相邻上下文仍可能有辨识性，请勿直接对外分享预览。

## 比较同一批样本上的两个模型

`compare_models(samples, threshold_bps=10000)` 的每条样本都只存一份原文长度和参考标注，A、B各有独立预测数组。正差值表示B的表现更好。全局指标通过累计计数计算，逐文档的进退用整数交叉相乘比较。

`gained` 是B新命中的参考下标，`lost` 是B不再命中的参考下标，`both_missed` 是两边都遗漏的参考下标。`extra_a` 与 `extra_b` 分别指向原预测。即使F1打平，也能看到是否换了一批命中项。若金标高度重复且有多个同分最优配对，请复核具体下标的含义。

### 差值的抽样波动

`paired_bootstrap(comparison, draws=1000, seed=20261212)` 以文档为单位有放回抽样，每次两边共用同一组下标，重新汇总TP、FP和FN，再计算B与A的微平均F1差值。返回原始差值及自助分布2.5%、97.5%最近秩分位点。可用[配对重采样的评测思路](https://aclanthology.org/W04-3250/)理解这种设计。种子决定可复现的伪随机序列，不用于加密。只接受2条及以上样本，重采样次数范围为100到100000。

它用于观察一批样本的波动。样本较少、文档相关或抽样有偏时区间可能误导。建议以独立来源为分组单位，连同样本数、种子及原始差值报告。不能由此推断部署后的必然收益。

## 统一的请求格式

`evaluate_json`、命令行和网页共用同一套解码逻辑。[三行完整样例](example/checks.jsonl)各含一个独立请求。

| mode值 | 输入 | 结果 |
|---|---|---|
| spans或省略 | documents、threshold_bps | 逐对区间、分标签统计、宏微平均 |
| tags | scheme、threshold_bps、documents，文档内含id、gold及predicted标签数组 | 实体级一对一配对和分标签指标 |
| conll | scheme、threshold_bps、input（按行排列的文本） | 实体报告及句内区间 spans，原文列不进入结果 |
| evidence | text、gold、claims、threshold_bps | 每条引用定位结果、未命中参考与计数 |
| redaction | size、expected、actual | 漏遮、误遮、正确覆盖的区间及位置数 |
| compare | samples、threshold_bps，可选bootstrap布尔值 | 两系统的文档和标签差异，可选差值区间 |

位置均为从0开始的半开区间。请求中若含真实语料，推荐本机离线处理。仅比较脱敏范围时只需提供坐标。错误报告会省略原始输入，但文档ID及标签可能进入分析结果，请使用不含个人信息的代号。

### 批量运行

使用UTF-8编码数据。两种批处理入口遇到无法解码的字节时以退出码2停止。每行一个独立请求，不会将上一行的区间与下一行混合。希望跨文档聚合时，把一批文档放入同一个请求。

```sh
moon build --target js --release
node tools/batch.mjs example/checks.jsonl > reports.jsonl
node tools/batch.mjs --fail-fast - < example/checks.jsonl
node tools/test-batch.mjs
```

读取文件或标准输入，跳过空行并保留实际行号。每个非空行对应一个JSON输出，非法记录报告失败并继续，指定 `--fail-fast` 时止于第一条错误。成功退出码为0，部分数据无效为1，缺少构建产物、空输入或读取失败为2。每次仅处理一个请求，单条过大的输入和高密度配对仍需相应的内存。请使用不同文件作为输入和输出。

### 浏览器操作

打开离线页面的「引文核对」，可导入UTF-8文本，选中文字添加参考，在右侧逐行输入引文。重复引文可用 `原句|前文|后文|标签` 精确限定，结果中的区间可回跳到正文。浏览器文本框把换行统一到LF，带回车的外部坐标须先对齐。若需处理含换行或竖线的引文，建议走JSON接口。编辑后旧结果自动失效，重新计算后方可导出。

若需复现交互测试，可在安装了Python Playwright和Chromium的环境执行 `python3 tools/test-ui.py`。使用本机Chrome时可设置 `SPANMATCH_BROWSER=chrome`。测试期间关闭页面网络。

在「脱敏检查」输入文档长度及两侧的区间坐标，点差异清单里的任意一段即可放大查看。演示只要求坐标。总长极大时，哪怕只漏遮一个位置也会列出范围，界面不会把未覆盖完全的比例显示成100%。

「模型对比」接受每行一条样本、样本数组或带有 `samples` 的单个JSON对象。页面控件决定阈值及是否重采样。切换A和B可反向分析变化，筛选“持平但命中项变化”可排查同分下的错误迁移。下载的JSON保留全部文档和标签指标。若输入额外字段，请勿在其中放入敏感原文。页面不向服务器发送数据。


「实体识别」可粘贴或导入CoNLL标注。先选BIO、BIOES或BILOU，再点“载入所选格式示例”，或直接输入自己的文件。点结果中的参考行号、预测行号可回到相应的词元。门槛变化后须重新计算。格式错误会标出物理行号和出错侧。网页限制一万行、五十万个UTF-16单位。报告保留实体类别与句内坐标，省略原文列。

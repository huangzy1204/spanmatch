# Spanmatch

在文本抽取、证据定位和时间段检测中，预测结果可能重复、跨过两段参考答案，或只多出几个字。Spanmatch把这些情况还原为同一文档、同一标签下的一对一区间配对，给出逐对证据、漏报和多报清单、整体和分标签指标。

## 离线试用

本地构建后打开 `demo/index.html`。页面已嵌入本项目编译的MoonBit评分函数，离线可用。选择「错位配对」，把门槛从40%改为41%，命中数会从2变为1。点击明细行可高亮对应区间。「编辑样例」可以输入自己的文字和区间。「导出报告」会把输入文字和结果保存在本机JSON文件中，请妥善保管。演示页每侧至多40条，最多80个Unicode码点。库本身不设置这个演示上限。

克隆源码后，若缺少生成的演示页，执行下方的构建命令。示例界面和独立测试程序使用JavaScript，评分代码仅依赖MoonBit标准库。

## 本地构建与测试

使用[官方工具链](https://www.moonbitlang.com/download/)与Node.js 22或24。本地验证版本为moon 0.1.20261207、moonc 1.0.0-rc2+ca74ebe6d和Node 24.17.0。Native编译需要C工具链。项目根目录没有外部包依赖。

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

macOS或Linux可运行 `bash tools/verify.sh` 一次检查四种后端、运行调试与发布测试、示例与差分测试，并重建演示页。图形页面无需网络或服务器。

## 为什么不能先挑最像的一对

原文“广州图书馆东门入口”，四段的标签都是“地点”。若门槛为40%，只按重合度从大到小选择，会先配G1与P1，剩下的G2与P2完全不重叠。

| 参考区间 | P1 广州图书馆东门入口 | P2 广州 |
|---|---:|---:|
| G1 广州图书馆 | 5/9 | 2/5 |
| G2 东门入口 | 4/9 | 0 |

全局选择G1与P2、G2与P1能命中两处。门槛升至41%后，2/5不再达标。这组输入和预期结果见 `example/input.json` 与 `example/report.json`。

## 接入

在同一模块的另一个包里引入 `"huangzy1204/spanmatch"`。此处使用本仓库的模块名，当前可从源码本地构建。`pkg.generated.mbti` 是工具链导出的完整接口。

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

UTF-8中的字节范围[3,7)和浏览器UTF-16范围[1,3)都指向同一个表情。`text_document`先把两个范围转换到Unicode码点坐标，再比较边界。若需要保留原始字节、毫秒、视频帧或词元为计量单位，可直接构建 `Document`，同一文档内两侧须使用同一单位。提供的JSON入口只接收统一坐标。

- `evaluate(documents, threshold_bps=10000)` 默认只认完全重合。门槛是0至10000的整数，4000表示40%。设为0时仍要求有正长度的交集。
- `TextIndex::new(text)` 建立偏移表。`convert` 和 `translate` 拒绝落在UTF-8字符内部或UTF-16代理对中间的下标。没有自动正规化，组合字符按码点计数。
- `evaluate_json(input)` 接收 `threshold_bps` 和 `documents`，后者的元素包含 `id`、`size`、`gold`、`predicted`。每个区间都需提供整数 `start`、`stop` 和非空白 `label`。标签大小写敏感，文档ID唯一，区间满足0 ≤ start < stop ≤ size。坐标为有符号32位整数。命令行单参数适合小样例，长语料请直接调用库函数。
- 成功返回 `ok=true` 和 `report`。明细中的索引从0开始，对应输入顺序。失败返回 `ok=false` 和错误信息。区间校验错误会有 `detail` 数组。命令行处理无效请求时退出码为2。程序不修改调用方传入的区间列表。
- 每条参考和预测最多使用一次。TP为配对数，FP为多报数，FN为漏报数。精确率、召回率、F1的分母为零时取零。微平均先合并计数，宏平均对两侧出现过的标签逐类计算F1后取算术平均。两侧全空时宏平均也取零。

## 实现和边界

完全匹配把三元组(标签、起点、终点)映射到预测下标栈，按输入顺序消费，期望线性时间。宽松匹配按标签和区间起点扫描，只比较仍可能相交的异侧区间。正交集长度乘10000与并集长度乘门槛以64位整数比较。

将候选图拆成连通分量，孤立边直接配对。其余用带反向边的最短增广路，每次增加一个配对。正向代价取交并比乘一百万后向下取整的相反数，撤销旧配对则加回原权重。每一步都在当前配对数下取得最小代价，找不到增广路时配对数达到最大。故先最大化命中数，再最大化固定精度权重和。同分时按确定的输入顺序搜索。只有权重取整，门槛判断不取整。

设n为两侧区间总数，k为同标签相交对数。生成候选需O(n log n + k)，另有邻接表排序开销。大量嵌套或重复区间可使候选边数达到两侧长度的乘积，增广次数上限为每个分量较小侧的顶点数。宽松模式不适合把超大、全互相覆盖的集合直接放在同一条记录中。严格模式没有该候选图开销。

## 验证和来源

`tools/compare.mjs` 使用独立的枚举程序逐一试配小规模样本，只复用JSON接口。同时验证最优命中数、权重总和、单边唯一性、漏报和多报集合。`tools/bench.mjs` 提供稀疏、重复和稠密三个合成输入。测试结果不代表真实语料上模型的精度。

评分算法、合成示例、测试与页面为本项目编写，开发过程中使用了OpenAI Codex生成和迭代代码。工程由 `moon new` 初始化，CI基于其默认模板调整。MoonBit标准库来自 [moonbitlang/core](https://github.com/moonbitlang/core)，采用Apache-2.0。开源许可和上游声明见 `LICENSE`、`NOTICE`。演示页生成时一并嵌入。

## 逐字定位引文

`locate("甲说可以。乙说可以。", "可以", prefix="乙说")` 只返回第二个“可以”的范围，前后文参与判别但不计入引文本身。`count` 是包括相互重叠候选在内的精确总数，`ranges` 最多保留 `limit` 条，默认16条。空引文没有候选。单条查询用KMP扫描，时间随文本和查询长度线性增长。不合并空格、不替换标点，也不把第一处出现自动认定为正确答案。

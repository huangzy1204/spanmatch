# 从标注工具导入区间

在[标注导入页](https://huangzy1204.github.io/spanmatch/#imports)选择导出格式和坐标单位，然后粘贴内容或打开 UTF-8 文件。点“导入并评测”后，结果按文档展开。可按 ID 搜索或只看错例。下面的命令在仓库根目录运行。

## Doccano

[序列标注 JSONL](https://github.com/doccano/doccano/blob/master/backend/data_export/pipeline/examples/sequence_labeling/example.jsonl)按行保存文本和区间。Spanmatch 要求两份文件，一份参考，一份预测。每条记录只用一种区间表示法。

- `label` 或 `labels` 的值为 `[[起点, 终点, "类别"], ...]`。
- `entities` 是对象数组，每项提供 `start_offset`、`end_offset`、`label`。只评测实体范围，忽略关系。
- 两侧都带 ID 时，按 ID 关联后逐字核对原文。整数 ID 转为十进制字符串，必须在安全整数范围内。若两侧所有记录都没有 ID，就按唯一原文关联，返回 `row-1` 等代号。混用、缺失或重复会被拒绝。没有命中也要保留记录，使用空数组。

```sh
moon run cmd/spanmatch --target native -- --doccano example/doccano-gold.jsonl example/doccano-predicted.jsonl
moon run cmd/spanmatch --target native -- --doccano example/doccano-gold.jsonl --threshold-bps 5000 example/doccano-predicted.jsonl
```

示例中的两个文件顺序相反。严格匹配时 3 个实体命中、1 个多报、1 个漏报。阈值放宽至 50% 后全部 4 个命中。预测文件可以改从标准输入读取，参考文件仍须提供路径。

## Label Studio

导入[完整任务 JSON](https://labelstud.io/guide/task_format)。每个任务含 `data.text`、`annotations` 和 `predictions`。支持纯文本 [Labels 区间](https://labelstud.io/tags/labels)。程序跳过明确带有 `was_cancelled: true` 的结果，之后两侧必须各剩一组。请先在上游选定标注人或模型版本。Spanmatch 不会自动猜测多份候选中哪份有效。

每组的 `result` 是数组。每个区域的 `type` 必须为 `labels`，`value` 包含 `start`、`end` 和不重复、非空的 `labels` 数组。一个范围的多个类别分别评测。若有 `value.text`，还会核对这段文字是否与原文坐标一致。图片、HTML 和其他控件的结果不在此适配器的支持范围内。

```sh
moon run cmd/spanmatch --target native -- --label-studio example/label-studio.json
moon run cmd/spanmatch --target native -- --label-studio --unit scalar --threshold-bps 5000 example/label-studio.json
```

示例严格命中 1 处，放宽后命中 2 处。

## 坐标与输出

所有区间左闭右开。默认使用 Unicode 码点。若导出端按浏览器 UTF-16 单位计数，传 `--unit utf16`。按 UTF-8 字节计数传 `--unit utf8`。坐标落入字节序列或代理对内部会报错。两份 Doccano 文件单位不同时，使用库函数 `parse_doccano(gold, predicted, gold_unit=Utf8, predicted_unit=Utf16)`。不自动正规化 Unicode，也不修改输入文件。

返回 `report` 和统一为码点的 `spans`。后者可直接用作 `curve` 的 `documents`。两者都不包含原文和片段，但会保留 ID 和标签。长记录、高密度区间及大批文件建议在本机使用命令行。

## JSON 入口

也可以把导出内容作为字符串交给 `review_json` 或原生命令行。单位可选 `Scalar`、`Utf8`、`Utf16`。下例能直接作为一行 JSON 请求使用。

```json
{"mode":"doccano","gold":"{\"text\":\"广州\",\"label\":[[0,2,\"LOC\"]]}","predicted":"{\"text\":\"广州\",\"label\":[[0,1,\"LOC\"]]}","unit":"Scalar","threshold_bps":5000}
```

单个对象、对象数组和每行一个对象均可读取。重复字段在任何嵌套层级都会被拒绝。格式错误的行列从 1 开始，数组记录号从 1 开始，报告中区间下标从 0 开始。

# 两个真实中文分词模型的得失

同一篇文章换一个分词器，哪些词会切得更准，哪些原本正确的词会被切错？本实验在相同原文上分别运行 [Jieba 0.42.1](https://pypi.org/project/jieba/0.42.1/) 和 [PKUSEG mixed](https://github.com/lancopku/pkuseg-python/releases/tag/v0.0.16)。Spanmatch 接收双方的实际输出，按参考区间一对一评分。

## 500 句公开测试

[UD Chinese GSDSimp](https://universaldependencies.org/treebanks/zh_gsdsimp/index.html) r2.19 测试集包含 500 句，12,010 个参考词元。每个词元都标成 W，保留标点。偏移按原文 Unicode 码点计算，空白保留原坐标且不计成词元。边界必须完全一致才算命中。

| 系统 | 命中 | 多报 | 漏报 | 精确率 | 召回率 | 微平均 F1 |
|---|---:|---:|---:|---:|---:|---:|
| A · Jieba | 9,153 | 1,751 | 2,857 | 83.94% | 76.21% | 79.89% |
| B · PKUSEG | 9,312 | 1,679 | 2,698 | 84.72% | 77.54% | 80.97% |

B 比 A 高约 **1.08 个百分点**。按句子配对重采样 1,000 次，种子 20261212，差值的 95% 百分位区间为 **[−0.00052, +2.11682] 个百分点**，包括零。不同语料的分词标准可能不同，句子也可能相关。这里不推断普遍优劣，也无法排除预训练语料与测试集重合。

- 243 句提高，176 句下降，81 句持平。**持平的句子中有 24 句命中的具体词发生了变化**。
- B 多命中 1,237 个原来未匹配的参考区间，同时失去 1,078 个旧命中，净增加 159 个。
- 例如 `test-s5`，两边各命中 7 个，F1 同为 0.70。B 找回了 [7,8) 和 [8,9)，但丢失了 [9,11) 和 [11,12)。若这四个位置属于业务关心的词，仅看均分就不足以决定是否替换模型。
- 脚本另用 Python 集合运算对照每句的得失、共同漏报、多报下标及汇总分数。两个实现的差异为 0。[完整统计与输入摘要](../example/segmenters.json)

### 阈值怎么影响结论

上述主结果要求起点和终点完全一致。若下游应用允许部分重叠，`comparison_curve` 给出 21 个计分区间。下表从同一批预测中取三个门槛。选择门槛应遵循任务定义，不能事后只报告差异最大的一档。

| 最低交并比 | Jieba F1 | PKUSEG F1 | B − A（百分点） |
|---:|---:|---:|---:|
| 50% | 92.98% | 93.39% | +0.40 |
| 75% | 80.30% | 82.95% | +2.65 |
| 100% | 79.89% | 80.97% | +1.08 |

差值按舍入前的分数计算。工作台的「分词实测」可以展开曲线，逐句明细始终按严格口径显示。要在不同门槛下重算每句的得失，请在「模型对比」载入复现脚本生成的完整配对输入。

## 可操作的 24 句独立示例

[原始参考切分](../example/segmentation-input.tsv)是为本项目单独编写的教学样例。先确定参考，再实际运行同一组模型，得到[可直接评分的输入](../example/segmentation.json)。这 24 句没有加入上面 500 句统计。示例的参考切分是一种标注约定，遇到歧义可以另行标注对比。

打开[分词实测](https://huangzy1204.github.io/spanmatch/#study)可检查 C05。点击“500 句明细”查看[逐句统计](../example/segmenter-scores.tsv)及散点图。点击持平句中的变化数量可以筛选全部 24 条同分变化。也可以直接用原生程序重算。

```sh
moon run cmd/spanmatch --target native -- example/segmentation.json
```

C05 的原文是“请把车停在长江大桥南入口。”。参考把中间部分切成“长江 / 大桥 / 南 / 入口”。模型 A 合并“长江大桥”，模型 B 合并“南入口”。两边都匹配 8 个参考词，F1 都约为 84.21%。如果下游任务关注出入口方向，B 在这里新增的风险值得单独复核。

## 完整复现

先在仓库根目录构建原生程序。模型推理单独使用 Python 3.12，发布的 MoonBit 库无需安装这些包。下面命令适用于 macOS 或 Linux，首次需要访问 PyPI、GitHub 和公开语料地址。建议将环境和缓存建在仓库之外。

```sh
moon build --target native --release
python3.12 -m venv ../segment-env
../segment-env/bin/python -m pip install -r tools/segmenters.txt
../segment-env/bin/python tools/compare_segmenters.py --cache ../segment-data --download --check
```

再次运行可以去掉 `--download`。脚本校验语料、词典和模型摘要后才加载。它在缓存目录中生成 `comparison-500.json`、`report-500.json`、`segmentation.json`、`segmenters.json` 和 `segmenter-scores.tsv`。前两个文件分别是完整评测输入和输出，包含位置及句子 ID，不附原文。后三个文件用于对照仓库记录。`--check` 会验证示例输入、汇总和逐句统计。可把 `comparison-500.json` 导入网页的模型对比入口，使用 100% 门槛查看全部差异。

持续集成使用冻结的 24 句输出检查原生与 JS 一致性，避免每次构建都下载模型。重新运行两个模型需要单独执行上面的推理命令。

## 来源

- A 使用 [Jieba](https://github.com/fxsjy/jieba) 精确模式，启用 HMM，使用包内词典。
- B 使用 [spacy-pkuseg 1.0.2](https://pypi.org/project/spacy-pkuseg/1.0.2/) 加载 [PKUSEG v0.0.16 的官方 mixed.zip](https://github.com/lancopku/pkuseg-python/releases/tag/v0.0.16)，不启用用户词典或词性标注。归档 SHA-256 与适配器内置值双重校验。
- 测试集固定在 [UD Chinese GSDSimp r2.19](https://github.com/UniversalDependencies/UD_Chinese-GSDSimp/tree/9cec74a70258bd354327d40a8e9837d942d88f85)，由 Peng Qi、Koichi Yasuoka 等贡献，按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 发布。仓库只保存公开语料上的统计、标识符和复现脚本。原始语料、权重与完整测试标注不随包分发。

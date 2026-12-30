# 用中文树库复核逐条差异

## 检查目标

同一批中文材料的不同标注版本，词性和分词可能同时变化。如果只按行号比较词元，一处切分变化就可能错开后面的整句。这里用三次真实发布的标注，检查Spanmatch能否在共同原文上找出变化。所有测试只比较数据版本，不能解释为模型推理结果或语言学质量排名。

## 数据与复现

[UD Chinese GSDSimp](https://universaldependencies.org/treebanks/zh_gsdsimp/index.html) 由Peng Qi、Koichi Yasuoka等贡献，采用[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)许可。使用测试划分的[r2.11](https://github.com/UniversalDependencies/UD_Chinese-GSDSimp/tree/fbada75c3f2c10c216ad284354a4c9cd1e3c150b)、[r2.16](https://github.com/UniversalDependencies/UD_Chinese-GSDSimp/tree/9b1fc1d388b8f4ac7cf12a704995618571454b80)和[r2.19](https://github.com/UniversalDependencies/UD_Chinese-GSDSimp/tree/9cec74a70258bd354327d40a8e9837d942d88f85)。项目只发布复现实验的脚本与统计结果。原语料保存在用户指定的缓存目录，未随代码打包。

从仓库根目录运行，首次下载需网络。脚本使用Python 3.9+标准库，核对文件摘要，遇到原文、词元或句子标识不一致会中止。再次运行时可去掉 `--download` 离线复现。

```sh
moon build --target native --release
python3 tools/ud_review.py --cache ../spanmatch-ud-cache --download
```

1. 以句子ID关联三个版本，确认500条句子的原文逐字一致。遍历每个词元，按原文码点计算起止位置，保留原文空白。词元的UPOS词性作为标签。
2. 将r2.19当作比较基准，r2.11为A，r2.16为B。按起点、终点和标签完全相同计一次匹配。用Python集合运算独立计算结果，逐句检查新增、丢失、共同遗漏、各侧多报和各类计数。
3. 对A与基准之间分词完全相同的498句，再把每个词元编码成一个BIO单词元实体，使用原生CoNLL命令行做第二次核对。另两句只参加按原文坐标的完整比较。

## 复核结果

原文共19,235个码点，基准含12,010个词元区间。漏报、多报均相对于r2.19。

| 对比版本 | 命中 | 多报 | 漏报 | 微平均F1 |
|---|---:|---:|---:|---:|
| A · r2.11 | 11,445 | 567 | 565 | 95.2877% |
| B · r2.16 | 12,007 | 5 | 3 | 99.9667% |

B与基准更一致的句子共320条，180条持平。B比A多匹配562个参考区间，未丢失原有匹配。CoNLL复核得到11,393次命中、558次多报和558次漏报。两条验证路径各自与独立实现一致，差异数为零。这里使用的是两个历史版本作对照，r2.19也可能仍有错误。

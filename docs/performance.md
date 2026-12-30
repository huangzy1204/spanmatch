# 两个性能实验

这里测量的是在同一台机器上向已加载的 MoonBit JavaScript 模块传入 JSON、得到 JSON 字符串的总时间。计时包括解码、定位或配对、报告编码。没有计入加载模块、生成输入、终端打印及测试程序校验输出的时间。单次实验不能预测其他机器的性能。

## 结果

macOS arm64，Node.js v24.17.0，moonc 1.0.0-rc3+59b6157b9，JS release 构建。取重复测量中位数，单位为毫秒。两项实验使用各自改动前的提交为基线。

| 十万码点中的不同引文数 | [逐条扫描](https://github.com/huangzy1204/spanmatch/commit/4ccd2d645480b61a77b39a0e455f8b14f9390555) | 共用一次扫描 |
|---:|---:|---:|
| 1 | 0.973 | 0.967 |
| 16 | 6.679 | 1.770 |
| 128 | 46.759 | 2.780 |
| 512 | 185.663 | 4.333 |

每条引文带前后文，中间含数字和非 BMP 字符。构造前缀树的时间也在计时内。每项预热 2 次、测量 7 次。每次都要求两个版本输出的完整 JSON 字符串一致，且全部引文命中。单条引文仍走 KMP，单次差异在计时波动范围内。

| 每侧区间数与形态 | [逐个顶点配对](https://github.com/huangzy1204/spanmatch/commit/c503eb960190842bb6e1e4a79ea8ebfea0a726d5) | 按重复数设置容量 |
|---|---:|---:|
| 300 条，分别重复两种范围 | 144.245 | 2.282 |
| 10,000 条，分别重复两种范围 | 未运行 | 27.933 |
| 120 条，范围各异且密集相交 | 15.662 | 13.736 |
| 250 条，范围各异且密集相交 | 120.746 | 99.736 |

每种组合启动单独进程，预热 1 次、测量 5 次。重复样本中的长预测必须让出局部更好的配对，才能命中全部参考。旧算法在 10,000 条的样本中会生成 7500 万条候选边，因此没有运行该组基线。新算法只需 3 条组间边，仍返回 10,000 个独立结果。脚本检查命中数并在重复样本上检查总权重，也输出包含 Node 运行时的进程峰值常驻内存。

## 如何复现

在仓库根目录执行以下命令。只测当前版本时省略对比脚本的最后一个参数即可。请只把可信的本地 JS 构建作为参数传入。

```sh
moon build --target js --release
node tools/compare.mjs
node tools/bench-quotes.mjs
node tools/bench-capacity.mjs
```

对比旧版需要包含仓库历史的 Git 克隆和相同编译器。以下命令把旧版本放进新建的临时目录，不改变当前检出的代码。

```sh
base=$(mktemp -d)
for rev in 4ccd2d6 c503eb9; do
  mkdir "$base/$rev"
  git archive "$rev" | tar -x -C "$base/$rev"
  (cd "$base/$rev" && moon build --target js --release)
done
node tools/bench-quotes.mjs "$base/4ccd2d6/_build/js/release/build/cmd/webapi/webapi.js"
node tools/bench-capacity.mjs "$base/c503eb9/_build/js/release/build/cmd/webapi/webapi.js"
```

验证算法正确性另用 `tools/compare.mjs`。它枚举每条参考可以选择的预测和不命中的选项，以整数运算求出最优命中数和权重。覆盖 18,144 个穷举组合、10,000 个固定种子的随机组合和 4,096 个两侧重复数各异的组合。它还核对实际配对是否合法、漏报多报清单及汇总计数。

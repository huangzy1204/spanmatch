# Spanmatch

A MoonBit library for evaluating labeled spans. It gives each prediction at most one reference, returns the original indices of matched and unmatched items, and explains what changed between two sets of predictions.

[中文文档](README.md) · [Interactive workbench](https://huangzy1204.github.io/spanmatch/) · [Package](https://mooncakes.io/docs/huangzy1204/spanmatch) · [Offline release](https://github.com/huangzy1204/spanmatch/releases/tag/v0.2.0) · [API](pkg.generated.mbti)

## Try it

Use [MoonBit](https://www.moonbitlang.com/download/) with `moonc` 1.0.0-rc3 or later. This runs four self-checking examples from the published module. The output labels are in Chinese.

```sh
moonx huangzy1204/spanmatch/examples/quickstart@0.2.0
```

The examples find one citation and reject one unlocatable quote, detect one missed and one extra masked position, show how a 50% overlap threshold changes entity recall, and compare two models that have equal F1 but hit different references.

[![Offline workbench with alignment and F1 breakpoints](docs/images/workbench.png)](https://huangzy1204.github.io/spanmatch/#spans)

## Add it to a project

```sh
moon new --user example --name review review
cd review
moon add huangzy1204/spanmatch@0.2.0
```

In the generated project, use this `cmd/main/moon.pkg` file.

```moonbit
import {
  "huangzy1204/spanmatch",
}

pkgtype(kind: "executable")
```

Then set `cmd/main/main.mbt` to the following example. It uses a prefix to select the second occurrence of a repeated phrase.

```moonbit
///|
fn main {
  let found = @spanmatch.locate("甲说可以。乙说可以。", "可以", prefix="乙说")
  for r in found.ranges {
    println("[\{r.start}, \{r.stop})")
  }
}
```

Run `moon run cmd/main`. The expected output is `[7, 9)`. Offsets in text use zero-based Unicode scalar indices. The stop offset is exclusive. Use `TextIndex` or `text_document` to convert UTF-8 bytes or UTF-16 code units. An offset inside a character is rejected.

## Use the native CLI

Clone the repository for the example files. The native backend needs a C toolchain.

```sh
git clone https://github.com/huangzy1204/spanmatch.git
cd spanmatch
moon run cmd/spanmatch --target native -- --help
moon run cmd/spanmatch --target native -- --jsonl example/checks.jsonl
moon run cmd/spanmatch --target native -- --conll BIO example/locations.conll
moon run cmd/spanmatch --target native -- --label-studio example/label-studio.json
moon run cmd/spanmatch --target native -- --doccano example/doccano-gold.jsonl example/doccano-predicted.jsonl
moon run cmd/spanmatch --target native -- example/curve.json
```

- Read UTF-8 from a file or standard input. With `--jsonl` each nonblank line is an independent request. Add `--fail-fast` to stop at the first rejected record.
- CoNLL input uses the final two columns as gold and predicted tags. Choose BIO, BIOES or BILOU. Blank lines separate sentences.
- Doccano input accepts two exports with `text` and `label` triples or entity objects. Rows are joined by ID or, if all IDs are missing, unique text. Reject mismatched texts and duplicate keys.
- Label Studio input accepts plain-text tasks with one active annotation and one prediction. Only `labels` regions are supported. Use `--unit scalar`, `--unit utf8` or `--unit utf16` to match the export.
- The native executable exits with 0 for success, 1 for rejected data, and 2 for usage, empty input or I/O errors. JSON output may include document identifiers and labels.

## Interpret the scores

A valid pair must have the same document and case-sensitive label. The default threshold is 10,000 basis points, requiring exact boundaries. At zero, a positive intersection is still required. The overlap solver first maximizes the number of pairs, then the sum of IoUs floored to millionths. Eligibility is computed separately with integer arithmetic. Equivalent inputs in different orders preserve attribution to reference spans. Several optimal explanations can still exist.

`threshold_curve` returns the first integer threshold of every micro-score plateau. The shipped example has 2 hits at 0, 1 at 4001 and 0 at 5556. Precision, recall and F1 use zero for a zero denominator. Use `comparison_curve` on paired samples to merge the breakpoints of both systems. Relative ranking can change with the threshold.

On 500 sentences from UD Chinese GSDSimp r2.19, Jieba scored 79.89% micro F1 and PKUSEG 80.97%. Of 81 tied sentences, 24 had different successful matches. The paired bootstrap interval for the aggregate difference includes zero. The [study](docs/segmenters.md) includes model and corpus hashes. Its 24 original interactive sentences are separate from the 500-sentence benchmark.

## Verify and build the single-file app

```sh
moon check --target all --deny-warn
moon build --target all --release --deny-warn
moon test --target all --deny-warn
node demo/build.mjs
python3 tools/test_package.py
```

Open `demo/index.html` locally. Use Node.js 22 or 24 and Python 3.9+ for independent checks. On macOS or Linux, `bash tools/verify.sh` also runs optimized tests, differential checks, import tests and original-index checks. Use `python3 tools/test_package.py --registry` after a release to test installation with a fresh package cache.

The browser UI is in Chinese. The JSON button exports data, and the other download button creates a printable, offline HTML report. The span editor's JSON can contain source text. Review IDs and labels before sharing.

The MoonBit library has no third-party module dependencies. The code and documentation were developed with assistance from OpenAI Codex. See [Apache-2.0](LICENSE), [third-party notices](NOTICE) and [changes](CHANGELOG.md).

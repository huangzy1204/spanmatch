# Changelog

## 0.2.0 · 2026-12-30

### Matching and input

- Deterministic overlap assignment now orders unique signatures by label, start and end before solving ties. Reordering identical predictions no longer creates apparent gains or losses. Returned indices still point to the original arrays. Equal-cost examples may therefore have different pair identities from 0.1.0.
- The browser passes unparsed comparison text to MoonBit. Duplicate object fields, including escaped and nested duplicates, are rejected with line and column information. Previously the browser could keep the last value.
- `threshold_curve` returns every change in micro counts over all 10,001 integer thresholds. `comparison_curve` merges both sides of a paired evaluation. A plateau describes counts only. Individual pairs can change inside a plateau.
- Added strict Doccano and Label Studio adapters, explicit offset units, and file and standard-input support in the native CLI.

### Examples and interface

- Added a reproducible two-model study with frozen per-sentence statistics for 500 public Chinese test sentences and an independent set of 24 interactive examples.
- Rebuilt the offline workbench with Unicode text selection, keyboard-accessible pair inspection, an interactive F1 curve, score filters and printable HTML reports.
- Added English setup instructions and checks for the actual package, examples, original-index mapping, imports and offline report downloads.

## 0.1.0 · 2026-12-30

First published release. Includes one-to-one exact and overlap scoring, Unicode conversion, context-aware citation matching, redaction coverage, paired model comparison, bootstrap intervals, BIO/BIOES/BILOU decoding, native JSONL and CoNLL processing, and a browser demo.

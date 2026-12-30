///|
test "arguments reject ambiguous mode and misplaced flags" {
  for
    args in [
      ["--jsonl", "--pretty"],
      ["--fail-fast"],
      ["--jsonl", "--conll", "BIO"],
      ["--conll"],
      ["--conll", "foo"],
      ["--unknown"],
      ["a", "b"],
      ["--pretty", "--pretty"],
      ["--threshold-bps", "0"],
      ["--conll", "BIO", "--threshold-bps", "10001"],
      ["--conll", "BIO", "--threshold-bps", "-1"],
      ["--conll", "BIO", "--threshold-bps", "bad"],
    ] {
    assert_true(parse_args(args) is None)
  }
}

///|
test "default reads stdin; explicit threshold is valid with CoNLL" {
  let opts = parse_args([]).unwrap()
  assert_true(opts.path == "-" && opts.format == Single)
  let batch = parse_args(["--jsonl", "--fail-fast", "-"]).unwrap()
  assert_true(batch.format == Lines && batch.fail_fast)
  let col = parse_args([
    "--pretty", "--conll", "BIO", "--threshold-bps", "5000", "f",
  ]).unwrap()
  assert_true(col.pretty && col.path == "f" && col.threshold == 5000)
  assert_true(
    single_response("A B-PER B-PER\nB I-PER O", col)
    is { "ok": true, "report": { "micro": { "tp": 1, .. }, .. }, .. },
  )
  assert_true(single_response("A I-BAD O", col) is { "ok": false, .. })
  assert_true(single_response(EXAMPLE, opts) is { "ok": true, .. })
  assert_true(
    parse_args(["--conll", "BIOES"]).unwrap().format == Columns(BIOES),
  )
  assert_true(
    parse_args(["--conll", "BILOU"]).unwrap().format == Columns(BILOU),
  )
}

///|
fn pair_doc(
  id : String,
  gold : Array[@spanmatch.Span],
  a : Array[@spanmatch.Span],
  b : Array[@spanmatch.Span],
) -> @spanmatch.PairInput {
  { id, size: 30, gold, a, b, }
}

///|
test "a draw can hide simultaneous gains and losses" {
  let x = span(0, 2)
  let y = span(4, 6)
  let z = span(6, 8)
  let p = @spanmatch.compare_models([pair_doc("one", [x, y, z], [x], [y])])
  let row = p.documents[0]
  assert_eq(row.gained, [1])
  assert_eq(row.lost, [0])
  assert_eq(row.both_missed, [2])
  assert_eq(p.unchanged, 1)
  assert_eq(p.micro.delta_f1, 0.0)
}

///|
test "micro is computed from counts and not a mean of per-document F1" {
  let x = span(0, 2)
  let y = span(4, 6)
  let p = @spanmatch.compare_models([
    pair_doc("s", [x], [x], []),
    pair_doc("l", [x, y], [], [x, y]),
    pair_doc("e", [], [], []),
  ])
  assert_eq(p.improved, 1)
  assert_eq(p.regressed, 1)
  assert_eq(p.unchanged, 1)
  assert_eq(p.micro.a.tp, 1L)
  assert_eq(p.micro.b.tp, 2L)
  assert_eq(p.micro.delta_f1, 0.8 - 0.5)
}

///|
test "prediction only labels and repeated candidates" {
  let x = span(0, 2)
  let p = @spanmatch.compare_models([
    pair_doc("e", [x], [x, x], [x, span(9, 10, label="Z")]),
  ])
  assert_eq(p.labels.length(), 2)
  assert_eq(p.labels[1].label, "Z")
  assert_eq(p.labels[1].change.a.fp, 0L)
  assert_eq(p.labels[1].change.b.fp, 1L)
  assert_eq(p.documents[0].extra_b, [1])
  assert_eq(p.documents[0].extra_a, [1])
}

///|
test "validate paired document and side before reporting any delta" {
  let d = pair_doc("e", [], [], [span(1, 31)])
  assert_true(
    (Ok(@spanmatch.compare_models([d])) catch { e => Err(e) })
    is Err(BadRange("e", "b", 0, 1, 31)),
  )
  let v = pair_doc("id", [], [], [])
  assert_true(
    (Ok(@spanmatch.compare_models([v, v])) catch { e => Err(e) })
    is Err(DuplicateId("id")),
  )
}

///|
test "symmetric comparison and partial matching" {
  let x = span(0, 2)
  let y = span(0, 3)
  let ab = @spanmatch.compare_models(
    [pair_doc("1", [x], [], [y])],
    threshold_bps=5000,
  )
  let ba = @spanmatch.compare_models(
    [pair_doc("1", [x], [y], [])],
    threshold_bps=5000,
  )
  assert_eq(ab.improved, ba.regressed)
  assert_eq(ab.micro.delta_f1, 1.0)
  assert_eq(ab.micro.delta_f1, -ba.micro.delta_f1)
}

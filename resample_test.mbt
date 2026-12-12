///|
test "every paired draw of identical systems gives zero" {
  let a = span(0, 5)
  let b = span(2, 9)
  let c = @spanmatch.compare_models([
    pair_doc("1", [a], [a], [a]),
    pair_doc("2", [a], [b], [b]),
    pair_doc("3", [a], [], []),
  ])
  let r = @spanmatch.paired_bootstrap(c)
  assert_eq(r.low, 0.0)
  assert_eq(r.high, 0.0)
  assert_eq(r.samples, 3)
}

///|
test "resample whole documents with deterministic seeded variation" {
  let a = span(0, 1)
  let c = @spanmatch.compare_models([
    pair_doc("1", [a], [a], []),
    pair_doc("2", [a], [], [a]),
  ])
  let r = @spanmatch.paired_bootstrap(c, seed=-2, draws=1000)
  assert_true(r == @spanmatch.paired_bootstrap(c, seed=-2, draws=1000))
  assert_eq(r.low, -1.0)
  assert_eq(r.high, 1.0)
  assert_eq(r.delta, 0.0)
}

///|
test "a systematic gain stays positive across resampling" {
  let a = span(0, 1)
  let d = Array::makei(5, i => pair_doc(i.to_string(), [a], [], [a]))
  let c = @spanmatch.compare_models(d)
  let r = @spanmatch.paired_bootstrap(c, draws=101)
  assert_eq(r.low, 1.0)
  assert_eq(r.high, 1.0)
  assert_true(
    (Ok(@spanmatch.paired_bootstrap(c, draws=0)) catch { e => Err(e) })
    is Err(InvalidDraws(0)),
  )
}

///|
test "a single document does not yield a spurious interval" {
  let c = @spanmatch.compare_models([pair_doc("1", [], [], [])])
  assert_true(
    (Ok(@spanmatch.paired_bootstrap(c)) catch { e => Err(e) })
    is Err(TooFewDocuments(1)),
  )
}

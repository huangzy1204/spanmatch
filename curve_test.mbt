///|
test "exact curve preserves the last accepted integer IoU threshold" {
  let d = doc([span(0, 5), span(5, 9)], [span(0, 9), span(0, 2)])
  let steps = @spanmatch.threshold_curve([d])
  assert_eq(steps.map(s => s.threshold_bps), [0, 4001, 5556])
  assert_eq(steps.map(s => s.counts.tp), [2L, 1L, 0L])
  assert_eq(steps[1].counts.f1(), 0.5)
  for point in steps {
    assert_true(
      point.counts ==
      @spanmatch.evaluate([d], threshold_bps=point.threshold_bps).micro,
    )
  }
}

///|
test "a fully matched or empty document needs one point; duplicates aggregate" {
  let e = @spanmatch.threshold_curve([])
  assert_eq(e.length(), 1)
  assert_eq(e[0].counts.f1(), 0.0)
  let x = span(0, 3)
  let y = span(0, 1)
  let full = doc([x], [x, y])
  assert_eq(@spanmatch.threshold_curve([full]).length(), 1)
  let one = doc([x, x], [y, y])
  let two = @spanmatch.Document::{ ..one, id: "t", }
  let steps = @spanmatch.threshold_curve([one, two])
  assert_eq(steps.map(s => s.threshold_bps), [0, 3334])
  assert_eq(steps[1].counts.fp, 4L)
  assert_eq(steps[0].counts.tp, 4L)
}

///|
test "last exact point, single-basis-point edges and bad input" {
  let hi : @spanmatch.Document = {
    id: "hi",
    size: 2147483647,
    gold: [span(0, 2147483647)],
    predicted: [span(0, 2147483646)],
  }
  let lo : @spanmatch.Document = {
    id: "lo",
    size: 2147483647,
    gold: [span(0, 2147483647)],
    predicted: [span(0, 1)],
  }
  let steps = @spanmatch.threshold_curve([hi, lo])
  assert_eq(steps.map(s => s.threshold_bps), [0, 1, 10000])
  assert_eq(steps.map(s => s.counts.tp), [2L, 1L, 0L])
  assert_true(
    (Ok(@spanmatch.threshold_curve([lo, lo])) catch { e => Err(e) })
    is Err(DuplicateId(_)),
  )
}

///|
test "all thresholds agree with direct matching when a chain must be rerouted" {
  let d = doc([span(0, 6), span(1, 5), span(6, 10)], [
    span(0, 10),
    span(0, 3),
    span(1, 4),
  ])
  let points = @spanmatch.threshold_curve([d])
  let mut i = 0
  for t in 0..<=10000 {
    if i + 1 < points.length() && points[i + 1].threshold_bps == t {
      i += 1
    }
    assert_true(
      @spanmatch.evaluate([d], threshold_bps=t).micro == points[i].counts,
    )
  }
}

///|
test "curve wire response contains counts without any document identifiers" {
  let result = @spanmatch.review_json(
    (
      #|{"mode":"curve","documents":[{"id":"private","size":4,"gold":[{"start":0,"stop":4,"label":"x"}],"predicted":[{"start":1,"stop":2,"label":"x"}]}]}
    ),
  )
  assert_true(
    result
    is {
      "ok": true,
      "report": [{ "threshold_bps": 0, .. }, { "threshold_bps": 2501, .. }],
      ..
    },
  )
  assert_false(result.stringify().contains("private"))
}

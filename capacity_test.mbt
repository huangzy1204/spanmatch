///|
test "compressed overlap: reroute five thousand duplicate matches as one flow" {
  let n = 5000
  let gold = Array::makei(n * 2, i => {
    if i % 2 == 0 {
      span(0, 6)
    } else {
      span(6, 10)
    }
  })
  let predicted = Array::makei(n * 2, i => {
    if i % 2 == 0 {
      span(0, 10)
    } else {
      span(0, 3)
    }
  })
  let r = @spanmatch.evaluate([doc(gold, predicted)], threshold_bps=3000)
  assert_eq(r.micro.tp, 10000L)
  for i, h in r.documents[0].hits {
    assert_eq(h.gold, i)
    assert_eq(h.predicted, if i % 2 == 0 { i + 1 } else { i - 1 })
    assert_eq(h.iou_ppm, if i % 2 == 0 { 500000 } else { 400000 })
  }
}

///|
test "one capacity bucket splits over unequal alternatives" {
  let gold = [
    span(0, 6),
    span(6, 10),
    span(0, 6),
    span(0, 6),
    span(10, 15, label="Y"),
  ]
  let predicted = [
    span(0, 10),
    span(0, 10),
    span(0, 3),
    span(10, 15, label="Y"),
    span(0, 3),
  ]
  let r = @spanmatch.evaluate([doc(gold, predicted)], threshold_bps=3000)
  let row = r.documents[0]
  assert_eq(row.counts.tp, 5L)
  assert_eq(row.hits.fold(init=0, (v, h) => v + h.iou_ppm), 3000000)
  assert_eq(row.hits.map(h => h.gold), [0, 1, 2, 3, 4])
  let ids = row.hits.map(h => h.predicted)
  ids.sort()
  assert_eq(ids, [0, 1, 2, 3, 4])
}

///|
test "same span with another label has independent capacity" {
  let x = span(1, 6)
  let y = span(1, 6, label="Y")
  let d = doc([x, y, x, x], [x, y, y])
  let r = @spanmatch.evaluate([d], threshold_bps=0)
  assert_eq(r.documents[0].extra, [2])
  assert_eq(r.documents[0].missed, [2, 3])
  assert_eq(r.micro.tp, 2L)
}

///|
test "same-cardinality assignment prefers larger total weight after cancellations" {
  let a = span(2, 10)
  let b = span(3, 11)
  let c = span(2, 11)
  let d = doc([a, b, c, a, b], [c, c, a, b, c])
  let r = @spanmatch.evaluate([d], threshold_bps=4500)
  assert_eq(r.micro.tp, 5L)
  assert_eq(r.documents[0].hits.fold(init=0, (v, h) => v + h.iou_ppm), 4777776)
  assert_true(r == @spanmatch.evaluate([d], threshold_bps=4500))
}

///|
test "connected component may have fewer matches than either side" {
  // Two references both require the only left-hand candidate. The wide
  // reference connects all three predictions but cannot take both on the right.
  let d = doc([span(0, 3), span(1, 4), span(2, 10)], [
    span(0, 4),
    span(6, 7),
    span(6, 10),
  ])
  let r = @spanmatch.evaluate([d], threshold_bps=0)
  assert_eq(r.micro.tp, 2L)
  assert_eq(r.documents[0].extra, [1])
  assert_eq(r.documents[0].hits[1].gold, 2)
  assert_eq(r.documents[0].hits[1].predicted, 2)
}

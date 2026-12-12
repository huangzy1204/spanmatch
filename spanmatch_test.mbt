///|
fn span(a : Int32, b : Int32, label~ : String = "X") -> @spanmatch.Span {
  { start: a, stop: b, label, }
}

///|
fn doc(
  gold : Array[@spanmatch.Span],
  predicted : Array[@spanmatch.Span],
) -> @spanmatch.Document {
  { id: "text", size: 20, gold, predicted, }
}

///|
test "exact is default and keeps multiset cardinalities" {
  let t = span(0, 5)
  let r = @spanmatch.evaluate([doc([t, t], [t, t, t, span(0, 6)])])
  assert_eq(r.micro.tp, 2L)
  assert_eq(r.micro.fp, 2L)
  assert_eq(r.micro.fn_count, 0L)
  assert_eq(r.micro.f1(), 2.0 / 3.0)
  assert_eq(r.documents[0].hits[0].predicted, 0)
  assert_eq(r.documents[0].hits[1].predicted, 1)
  assert_eq(r.documents[0].extra, [2, 3])
}

///|
test "global reassignment beats largest local overlap" {
  let d = doc([span(0, 6), span(6, 10)], [span(0, 10), span(0, 3)])
  let s = @spanmatch.evaluate([d], threshold_bps=3000)
  assert_eq(s.micro.tp, 2L)
  assert_eq(s.documents[0].hits[0].predicted, 1)
  assert_eq(s.documents[0].hits[1].predicted, 0)
  let r = @spanmatch.evaluate([d], threshold_bps=4001)
  assert_eq(r.micro.tp, 1L)
  assert_eq(r.documents[0].hits[0].iou_ppm, 600000)
  assert_eq(r.documents[0].missed, [1])
  assert_eq(r.documents[0].extra, [1])
}

///|
test "prefer more matches, even at the expense of total IoU" {
  let d = doc([span(0, 10), span(0, 1)], [span(0, 10), span(9, 10)])
  let r = @spanmatch.evaluate([d], threshold_bps=1000)
  assert_eq(r.micro.tp, 2L)
  assert_eq(r.documents[0].hits[0].iou_ppm, 100000)
  assert_eq(r.documents[0].hits[1].iou_ppm, 100000)
}

///|
test "same cardinality prefers higher summed fixed-point IoU" {
  let d = doc([span(1, 10), span(2, 5)], [span(2, 5), span(1, 10)])
  let s = @spanmatch.evaluate([d], threshold_bps=1000)
  assert_eq(s.documents[0].hits[0].predicted, 1)
  assert_eq(s.documents[0].hits[1].predicted, 0)
  assert_eq(s.documents[0].hits[1].iou_ppm, 1000000)
}

///|
test "zero needs real overlap, endpoints do not touch" {
  let r = @spanmatch.evaluate(
    [doc([span(0, 5)], [span(5, 7)])],
    threshold_bps=0,
  )
  assert_eq(r.micro.tp, 0L)
  assert_eq(r.micro.fp, 1L)
  assert_eq(r.micro.fn_count, 1L)
}

///|
test "overlap just below and just above rational threshold" {
  let d = doc([span(2, 5)], [span(4, 5)])
  let r = @spanmatch.evaluate([d], threshold_bps=3333)
  assert_eq(r.documents[0].hits[0].iou_ppm, 333333)
  assert_eq(@spanmatch.evaluate([d], threshold_bps=3334).micro.tp, 0L)
}

///|
test "label mismatch counts as one miss and one extra" {
  let d = doc([span(0, 5, label="X")], [span(0, 5, label="x")])
  let r = @spanmatch.evaluate([d], threshold_bps=0)
  assert_eq(r.micro.tp, 0L)
  assert_eq(r.labels.length(), 2)
  assert_eq(r.labels[0].counts.fn_count, 1L)
  assert_eq(r.labels[1].counts.fp, 1L)
}

///|
test "identical offsets in different documents never match" {
  let d = doc([span(0, 5)], [])
  let b : @spanmatch.Document = {
    id: "other",
    size: 9,
    gold: [],
    predicted: [span(0, 5)],
  }
  assert_eq(@spanmatch.evaluate([d, b]).micro.tp, 0L)
}

///|
test "micro F1 and macro F1 diverge for rare labels" {
  let a = span(2, 3)
  let d = doc([a, a, a, span(5, 6, label="rare")], [a, a, a])
  let r = @spanmatch.evaluate([d])
  assert_eq(r.micro.precision(), 1.0)
  assert_eq(r.micro.recall(), 0.75)
  assert_eq(r.micro.f1(), 6.0 / 7.0)
  assert_eq(r.macro_f1, 0.5)
}

///|
test "empty corpus and empty document yield finite zeros" {
  let r = @spanmatch.evaluate([])
  assert_eq(r.macro_f1, 0.0)
  assert_eq(r.micro.precision(), 0.0)
  assert_eq(r.micro.recall(), 0.0)
  assert_eq(r.micro.f1(), 0.0)
  assert_eq(@spanmatch.evaluate([doc([], [])]).documents[0].hits.length(), 0)
}

///|
test "size up to 2^31-1 and one-point overlap" {
  let d : @spanmatch.Document = {
    id: "max",
    size: 2147483647,
    gold: [span(0, 2147483647)],
    predicted: [span(2147483646, 2147483647)],
  }
  let r = @spanmatch.evaluate([d], threshold_bps=0)
  assert_eq(r.documents[0].hits[0].union_size, 2147483647)
  assert_eq(r.documents[0].hits[0].iou_ppm, 0)
  assert_eq(@spanmatch.evaluate([d], threshold_bps=1).micro.tp, 0L)
}

///|
test "multiple valid tie breaks yield stable input indices" {
  let a = span(1, 3)
  let d = doc([a, a, a], [a, a])
  let r = @spanmatch.evaluate([d], threshold_bps=1)
  assert_eq(r.documents[0].missed, [2])
  assert_eq(r.documents[0].hits[0].predicted, 0)
  assert_eq(r.documents[0].hits[1].predicted, 1)
}

///|
test "reject reversed, empty, negative, out of range and blank label" {
  for
    s in [
      span(4, 3),
      span(2, 2),
      span(-1, 2),
      span(19, 21),
      span(1, 2, label="  "),
    ] {
    let r = Ok(@spanmatch.evaluate([doc([], [s])])) catch { e => Err(e) }
    assert_true(r is Err(_))
  }
}

///|
test "duplicate id and invalid thresholds are errors" {
  let d = doc([], [])
  assert_true(
    (Ok(@spanmatch.evaluate([d, d])) catch { e => Err(e) })
    is Err(DuplicateId("text")),
  )
  for t in [-1, 10001] {
    assert_true(
      (Ok(@spanmatch.evaluate([], threshold_bps=t)) catch { e => Err(e) })
      is Err(BadThreshold(_)),
    )
  }
  assert_true(
    (Ok(@spanmatch.evaluate([{ ..d, id: " ", }])) catch { e => Err(e) })
    is Err(EmptyId(0)),
  )
  assert_true(
    (Ok(@spanmatch.evaluate([{ ..d, size: -1, }])) catch { e => Err(e) })
    is Err(BadSize("text", -1)),
  )
}

///|
test "unicode conversion at mixed widths and an end boundary" {
  let idx = @spanmatch.TextIndex::new("中🙂ae\u{301}é")
  assert_eq(idx.size(Scalar), 6)
  assert_eq(idx.size(Utf8), 13)
  assert_eq(idx.size(Utf16), 7)
  for k in 0..<=6 {
    let b = idx.convert(k, source=Scalar, target=Utf8)
    let w = idx.convert(b, source=Utf8, target=Utf16)
    assert_eq(idx.convert(w, source=Utf16, target=Scalar), k)
  }
  assert_true(
    (Ok(idx.convert(2, source=Utf16, target=Scalar)) catch { e => Err(e) })
    is Err(InvalidOffset(_, 2)),
  )
  assert_true(
    (Ok(idx.convert(6, source=Utf8, target=Utf8)) catch { e => Err(e) })
    is Err(InvalidOffset(_, 6)),
  )
  assert_true(
    (Ok(idx.convert(7, source=Scalar, target=Utf8)) catch { e => Err(e) })
    is Err(InvalidOffset(_, 7)),
  )
}

///|
test "normalize Python, browser, and UTF-8 byte spans to one scalar" {
  let d = @spanmatch.text_document(
    "lang",
    "粤🙂文",
    gold=[span(3, 7)],
    predicted=[span(1, 3)],
    gold_unit=Utf8,
    predicted_unit=Utf16,
  )
  assert_eq(d.size, 3)
  assert_eq(d.gold[0].start, 1)
  assert_eq(d.predicted[0].stop, 2)
  assert_eq(@spanmatch.evaluate([d]).micro.tp, 1L)
}

///|
test "sparse documents keep input order" {
  let spans = Array::makei(10000, i => {
    span((9999 - i) * 10, (9999 - i) * 10 + 3)
  })
  let d : @spanmatch.Document = {
    id: "sparse",
    size: 100000,
    gold: spans,
    predicted: spans.rev(),
  }
  let r = @spanmatch.evaluate([d], threshold_bps=8500)
  assert_eq(r.micro.tp, 10000L)
  assert_eq(r.documents[0].hits[0].predicted, 9999)
  assert_eq(d.gold[0].start, 99990)
}

///|
test "JSON rejects malformed inputs and duplicate keys" {
  for
    s in [
      "{", "{}", "{\"threshold_bps\":1,\"threshold_bps\":2,\"documents\":[]}", "{\"threshold_bps\":3.1,\"documents\":[]}",
    ] {
    assert_true(@spanmatch.evaluate_json(s).contains("\"ok\":false"))
  }
  assert_true(
    @spanmatch.evaluate_json("{\"threshold_bps\":0,\"documents\":[]}").contains(
      "\"ok\":true",
    ),
  )
}

///|
test "one connected component may admit only a partial pairing" {
  let d = doc([span(0, 1), span(0, 1), span(0, 8)], [
    span(0, 1),
    span(4, 6),
    span(6, 8),
  ])
  let r = @spanmatch.evaluate([d], threshold_bps=0)
  assert_eq(r.micro.tp, 2L)
  assert_eq(r.micro.fp, 1L)
  assert_eq(r.micro.fn_count, 1L)
}

///|
test "JSON errors identify document, side and index" {
  let input =
    #|{"threshold_bps":5000,"documents":[
    #| {"id":"case","size":3,"gold":[],"predicted":[{"label":"X","start":1,"stop":4}]}]}
  let response = @spanmatch.evaluate_json(input)
  assert_true(response.contains("[\"BadRange\",\"case\",\"predicted\",0,1,4]"))
}

///|
test "every boundary of empty text is zero" {
  let idx = @spanmatch.TextIndex::new("")
  assert_eq(idx.size(Utf8), 0)
  assert_eq(idx.convert(0, source=Utf16, target=Utf8), 0)
  assert_true(
    (Ok(idx.convert(1, source=Utf8, target=Utf16)) catch { e => Err(e) })
    is Err(InvalidOffset(_, 1)),
  )
}

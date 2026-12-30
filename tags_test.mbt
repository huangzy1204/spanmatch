///|
test "BIO never joins adjacent B tags of the same type" {
  let actual = @spanmatch.decode_tags([
    "B-LOC", "B-LOC", "I-LOC", "O", "B-ORG-UNIT",
  ])
  assert_true(
    actual ==
    [
      span(0, 1, label="LOC"),
      span(1, 3, label="LOC"),
      span(4, 5, label="ORG-UNIT"),
    ],
  )
  assert_eq(@spanmatch.encode_tags(5, actual.rev()), [
    "B-LOC", "B-LOC", "I-LOC", "O", "B-ORG-UNIT",
  ])
}

///|
test "strict encodings round-trip every flat labeling up to five tokens" {
  fn generate(
    size : Int32,
    at : Int32,
    spans : Array[@spanmatch.Span],
  ) -> Unit raise {
    if at == size {
      for scheme in [@spanmatch.BIO, BIOES, BILOU] {
        let tags = @spanmatch.encode_tags(size, spans, scheme~)
        assert_true(@spanmatch.decode_tags(tags, scheme~) == spans)
      }
      return
    }
    generate(size, at + 1, spans)
    for end in (at + 1)..<=size {
      for label in ["地-点", "A"] {
        let more = spans.copy()
        more.push(span(at, end, label~))
        generate(size, end, more)
      }
    }
  }
  for n in 0..<=5 {
    generate(n, 0, [])
  }
}

///|
test "BIOES and BILOU have distinct boundaries" {
  let xs = [span(0, 1), span(1, 3), span(4, 7)]
  let a = @spanmatch.encode_tags(7, xs, scheme=BIOES)
  let b = @spanmatch.encode_tags(7, xs, scheme=BILOU)
  assert_eq(a, ["S-X", "B-X", "E-X", "O", "B-X", "I-X", "E-X"])
  assert_eq(b, ["U-X", "B-X", "L-X", "O", "B-X", "I-X", "L-X"])
  assert_true(@spanmatch.decode_tags(a, scheme=BIOES) == xs)
  assert_true(@spanmatch.decode_tags(b, scheme=BILOU) == xs)
}

///|
test "explicit tag errors for malformed input, orphan and incomplete entities" {
  for
    row in [
      ["B"],
      ["O-X"],
      ["I-"],
      ["B- "],
      ["B-X "],
      ["X-Y"],
      ["S-X"],
      [""],
      ["I-PER"],
      ["B-PER", "I-X"],
    ] {
    assert_true(
      (Ok(@spanmatch.decode_tags(row)) catch { e => Err(e) }) is Err(_),
    )
  }
  for row in [["B-X"], ["B-X", "B-Y"], ["B-X", "O"], ["B-X", "I-X", "S-Y"]] {
    assert_true(
      (Ok(@spanmatch.decode_tags(row, scheme=BIOES)) catch { e => Err(e) })
      is Err(IncompleteEntity(_, _, 0)),
    )
  }
  let d : @spanmatch.TaggedDocument = {
    id: "case",
    gold: ["O"],
    predicted: ["L-X"],
  }
  assert_true(
    (Ok(d.to_document(scheme=BILOU)) catch { e => Err(e) })
    is Err(UnexpectedInside("case", "predicted", 0)),
  )
  let uneven = { ..d, gold: [], }
  assert_true(
    (Ok(uneven.to_document()) catch { e => Err(e) })
    is Err(TokenCountMismatch("case", 0, 1)),
  )
}

///|
test "encoder refuses to discard nested spans or invent valid coordinates" {
  assert_true(
    (Ok(@spanmatch.encode_tags(4, [span(1, 4), span(2, 3)])) catch {
      e => Err(e)
    })
    is Err(NestedOrOverlapping(1)),
  )
  for
    s in [
      span(0, 0),
      span(-1, 2),
      span(1, 5),
      span(1, 3, label=""),
      span(0, 1, label=" x"),
    ] {
    assert_true(
      (Ok(@spanmatch.encode_tags(4, [s])) catch { e => Err(e) })
      is Err(InvalidTokenSpan(0)),
    )
  }
  assert_true(
    (Ok(@spanmatch.encode_tags(-1, [])) catch { e => Err(e) })
    is Err(InvalidTokenSpan(-1)),
  )
}

///|
test "projection spans include internal whitespace but skip external gaps" {
  let offsets = [band(2, 5), band(6, 10), band(12, 13)]
  assert_true(
    @spanmatch.project_tokens(offsets, [span(0, 2), span(2, 3)]) ==
    [span(2, 10), span(12, 13)],
  )
  for invalid in [[band(1, 3), band(2, 4)], [band(-1, 2)], [band(1, 1)]] {
    assert_true(
      (Ok(@spanmatch.project_tokens(invalid, [])) catch { e => Err(e) })
      is Err(InvalidTokenOffset(_)),
    )
  }
  assert_true(
    (Ok(@spanmatch.project_tokens(offsets, [span(0, 4)])) catch { e => Err(e) })
    is Err(InvalidTokenSpan(0)),
  )
}

///|
test "typed and JSON evaluations both compare entity spans" {
  let d : @spanmatch.TaggedDocument = {
    id: "sentence",
    gold: ["B-X", "I-X", "O"],
    predicted: ["B-X", "O", "O"],
  }
  let doc = d.to_document()
  assert_eq(@spanmatch.evaluate([doc]).micro.tp, 0L)
  assert_eq(@spanmatch.evaluate([doc], threshold_bps=5000).micro.tp, 1L)
  let payload =
    #|{"mode":"tags","scheme":"BIO","threshold_bps":5000,"documents":[{"id":"sentence","gold":["B-X","I-X","O"],"predicted":["B-X","O","O"]}]}
  let json = @spanmatch.evaluate_json(payload)
  assert_true(json.contains("\"iou_ppm\":500000"))
  let bad =
    #|{"mode":"tags","scheme":"BIO","threshold_bps":5000,"documents":[{"id":"sentence","gold":["O"],"predicted":["I-SECRET"]}]}
  let error = @spanmatch.evaluate_json(bad)
  assert_true(error.contains("UnexpectedInside"))
  assert_false(error.contains("SECRET"))
}

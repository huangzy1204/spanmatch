///|
test "Doccano reorders IDs, converts each coordinate system and validates text" {
  let a =
    #|{"id":"other","text":"甲","label":[]}
    #|{"id":9,"text":"粤🙂文","label":[[3,7,"E"]]}
  let b =
    #|[{"id":"9","text":"粤🙂文","entities":[{"start_offset":1,"end_offset":3,"label":"E"}]},
    #| {"id":"other","text":"甲","labels":[]}]
  let d = @spanmatch.parse_doccano(a, b, gold_unit=Utf8, predicted_unit=Utf16)
  assert_eq(d.length(), 2)
  assert_eq(d[0].id, "other")
  assert_eq(d[1].id, "9")
  assert_eq(d[1].size, 3)
  assert_true(d[1].gold == [span(1, 2, label="E")])
  assert_eq(@spanmatch.evaluate(d).micro.f1(), 1.0)
}

///|
test "Doccano records with no IDs join by unique text, never revealing it" {
  let a =
    #|{"text":"密文甲","label":[[1,3,"T"]]}
  let b =
    #|{"text":"密文乙","label":[]}
  let left = a + "\n" + b
  let right = b + "\n" + a
  let r = @spanmatch.review_json(
    (
      {
        "mode": "doccano",
        "gold": @json.to_json(left),
        "predicted": @json.to_json(right),
        "threshold_bps": 10000,
        "unit": "Scalar",
      } : Json).stringify(),
  )
  assert_true(
    r is { "ok": true, "report": { "micro": { "tp": 1, .. }, .. }, .. },
  )
  assert_false(r.stringify().contains("密文"))
  assert_true(r.stringify().contains("row-1"))
}

///|
test "mismatched Doccano exports cannot silently give a score" {
  let a =
    #|{"id":"x","text":"甲乙","label":[]}
  let b =
    #|{"id":"y","text":"同文","label":[]}
  let plain =
    #|{"text":"甲乙","label":[]}
  let wrong =
    #|{"id":"x","text":"乙甲","label":[]}
  for
    pair in [
      (a, b),
      (a, a + "\n" + b),
      (a + "\n" + a, a),
      (a, a + "\n" + a),
      (a, plain),
      (a, wrong),
      (plain + "\n" + plain, plain),
    ] {
    let (x, y) = pair
    assert_true(
      (Ok(@spanmatch.parse_doccano(x, y)) catch { e => Err(e) }) is Err(_),
    )
  }
}

///|
test "Doccano rejects bad labels, IDs, ranges and syntax before scoring" {
  let invalid = [
    "{\"id\":1.5,\"text\":\"a\",\"label\":[]}", "{\"id\":\" \",\"text\":\"a\",\"label\":[]}",
    "{\"text\":\"a\",\"label\":[[0,1,\" \"]]}", "{\"text\":\"a\",\"label\":[[0,2,\"A\"]]}",
    "{\"text\":\"a\",\"labels\":[[1,1,\"A\"]]}", "{\"text\":\"a\",\"label\":[[0,1,2]]}",
    "{\"text\":\"a\",\"label\":[[0,1.1,\"Z\"]]}", "{\"text\":\"a\",\"label\":[],\"labels\":[]}",
    "{\"text\":\"a\",\"entities\":[{}]}", "{\"text\":\"a\",\"text\":\"b\",\"label\":[]}",
    "{\"label\":[]}", "{\"text\":\"a\"}", "{\"text\":\"a\",\"label\":1}",
  ]
  for row in invalid {
    assert_true(
      (Ok(@spanmatch.parse_doccano(row, row)) catch { e => Err(e) }) is Err(_),
    )
  }
}

///|
test "Label Studio text tasks support multiple labels and skip cancelled work" {
  let text =
    #|[{"id":41,"data":{"text":"甲🙂乙"},"annotations":[
    #|{"was_cancelled":true,"result":[]},{"result":[
    #|{"type":"labels","value":{"start":1,"end":3,"text":"🙂","labels":["X","Y"]}}]}],
    #|"predictions":[{"result":[{"type":"labels","value":{"start":1,"end":3,"labels":["Y"]}}]}]}]
  let d = @spanmatch.parse_label_studio(text, unit=Utf16)
  assert_eq(d[0].size, 3)
  assert_eq(d[0].id, "41")
  assert_true(d[0].gold == [span(1, 2), span(1, 2, label="Y")])
  let r = @spanmatch.evaluate(d)
  assert_eq(r.micro.tp, 1L)
  assert_eq(r.documents[0].missed, [0])
  let bad = Ok(@spanmatch.parse_label_studio(text)) catch { e => Err(e) }
  assert_true(bad is Err(_))
}

///|
test "Label Studio never selects the first of several model versions" {
  let example =
    #|{"data":{"text":"safe"},"annotations":[{"result":[]}],"predictions":[{"result":[]}]}
  let d = @spanmatch.parse_label_studio(example)
  assert_eq(d[0].id, "row-1")
  let first = "{\"data\":{\"text\":\"safe\"},\"annotations\":[{\"result\":[]}],\"predictions\":"
  for
    shape in [
      "[]", "[{\"result\":[]},{\"result\":[]}]", "[{\"was_cancelled\":true,\"result\":[]}]",
      "7",
    ] {
    assert_true(
      (Ok(@spanmatch.parse_label_studio(first + shape + "}")) catch {
        e => Err(e)
      })
      is Err(_),
    )
  }
  let key = example.replace_all(old="\"data\"", new="\"id\":1,\"data\"")
  assert_true(
    (Ok(@spanmatch.parse_label_studio(key + "\n" + key)) catch { e => Err(e) })
    is Err(_),
  )
}

///|
test "Label Studio refuses unsupported types, invalid boundaries and stale fragments" {
  let prefix = "{\"data\":{\"text\":\"xy\"},\"annotations\":[{\"result\":[]}],\"predictions\":[{\"result\":["
  let suffix = "]}]}"
  for
    region in [
      "{\"type\":\"choices\",\"value\":{}}", "{\"type\":\"labels\",\"value\":{\"start\":1,\"end\":2,\"text\":\"x\",\"labels\":[\"L\"]}}",
      "{\"type\":\"labels\",\"value\":{\"start\":1,\"end\":2,\"labels\":[\"L\",\"L\"]}}",
      "{\"type\":\"labels\",\"value\":{\"start\":0,\"end\":2,\"labels\":[]}}", "{\"type\":\"labels\",\"value\":{\"start\":0,\"end\":3,\"labels\":[\"L\"]}}",
      "{\"type\":\"labels\",\"value\":null}",
    ] {
    let s = prefix + region + suffix
    assert_true(
      (Ok(@spanmatch.parse_label_studio(s)) catch { e => Err(e) }) is Err(_),
    )
  }
  let request = (
    {
      "mode": "label_studio",
      "unit": "Scalar",
      "input": "{\"data\":{}}",
      "threshold_bps": 10000,
    } : Json)
  assert_true(
    @spanmatch.review_json(request.stringify())
    is { "ok": false, "detail": ["BadDocument", "tasks", 1], .. },
  )
}

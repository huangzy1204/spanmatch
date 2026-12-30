///|
test "reject duplicate JSON fields in the CLI, browser and nested spans" {
  let bad =
    #|{"id":"d","size":3,"gold":[],"a":[],"b":[],"\u0062":[]}
  let good =
    #|{"id":"a","size":3,"gold":[],"a":[],"b":[]}
  let nested =
    #|{"id":"d","size":3,"gold":[],"a":[{"start":0,"start":1,"stop":2,"label":"L"}],"b":[]}
  for
    entry in [
      (bad, 1),
      ("[\n" + bad + "\n]", 2),
      ("\n" + good + "\n \n" + bad, 4),
      (nested, 1),
    ] {
    let (input, number) = entry
    let result = Ok(@spanmatch.parse_samples(input)) catch { e => Err(e) }
    guard result is Err(DuplicateField(line, col)) else {
      fail("expected a duplicate with location")
    }
    assert_eq(line, number)
    assert_true(col > 0)
  }
  let dup = @spanmatch.review_json(
    "{\"mode\":\"compare\",\"threshold_bps\":10000,\"samples\":[\n" + bad + "]}",
  )
  assert_true(dup is { "ok": false, "detail": ["DuplicateField", 2, _], .. })
  let hidden = @spanmatch.evaluate_json("{\"private-key\":1,\"private-key\":2}")
  assert_false(hidden.contains("private-key"))
}

///|
test "reading paired input accepts all supported shapes and strips extra fields" {
  let sample =
    #|{"id":"x","size":1,"gold":[],"a":[],"b":[],"text":"private"}
  let one = @spanmatch.parse_samples(sample)
  for
    input in [
      "[\n" + sample + "\n]",
      "\u{feff}" + sample,
      "{\"samples\":[" + sample + "]}",
    ] {
    assert_true(one == @spanmatch.parse_samples(input))
  }
  let records = @spanmatch.parse_samples(
    " \r\n" + sample + "\n\n" + sample + "\r\n",
  )
  assert_eq(records.length(), 2)
  let raw = "{\"mode\":\"parse_samples\",\"input\":" +
    @json.to_json(sample).stringify() +
    "}"
  let res = @spanmatch.review_json(raw)
  assert_true(res is { "ok": true, "report": [{ "id": "x", .. }], .. })
  assert_false(res.stringify().contains("private"))
}

///|
test "sample shape, syntax and empty input errors preserve record identity" {
  let sample =
    #|{"id":"x","size":1,"gold":[],"a":[],"b":[]}
  for
    input in [
      "", "[]", "{}", "true", "{\"samples\":null}", "[[1]]", "{\n\"missing\":", "\"bad\\q\"",
      "2e-",
    ] {
    assert_true(
      (Ok(@spanmatch.parse_samples(input)) catch { e => Err(e) }) is Err(_),
    )
  }
  assert_true(
    (Ok(@spanmatch.parse_samples(sample + "\n\n{bad")) catch { e => Err(e) })
    is Err(InvalidJson(3, _)),
  )
  assert_true(
    (Ok(@spanmatch.parse_samples("[\n" + sample + ",{}]")) catch {
      e => Err(e)
    })
    is Err(InvalidRecord(2)),
  )
  assert_true(
    (Ok(@spanmatch.parse_samples(sample + "\n\n7")) catch { e => Err(e) })
    is Err(InvalidRecord(3)),
  )
}

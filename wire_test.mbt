///|
test "JSON evidence output is position only" {
  let r = @spanmatch.evaluate_json(
    (
      #|{"mode":"evidence","text":"甲隐私🍵乙","threshold_bps":10000,"gold":[{"label":"x","start":1,"stop":4}],
      #|"claims":[{"label":"x","quote":"隐私🍵","prefix":"","suffix":""}]}
    ),
  )
  assert_true(r.contains("\"status\":\"Exact\""))
  assert_false(r.contains("隐私"))
}

///|
test "coordinates only for masks" {
  let r = @spanmatch.evaluate_json(
    (
      #|{"mode":"redaction","size":20,"expected":[{"start":0,"stop":5}],"actual":[{"start":1,"stop":5}]}
    ),
  )
  assert_true(r.contains("\"missed\":[{\"start\":0,\"stop\":1}]"))
  assert_true(r.contains("\"tp\":4"))
}

///|
test "wrong mode, bad datatype and duplicate fields never echo source text" {
  for
    input in [
      "{\"mode\":\"不回显\",\"documents\":[],\"threshold_bps\":5}", "{\"不回显\":1,\"不回显\":1}",
      "{\"mode\":\"redaction\",\"size\":\"不回显\"}", "{\"mode\":\"compare\",\"samples\":[],\"threshold_bps\":10,\"bootstrap\":9}",
    ] {
    let r = @spanmatch.evaluate_json(input)
    assert_true(r.contains("\"ok\":false"))
    assert_false(r.contains("不回显"))
  }
}

///|
test "bootstrap is explicit and checks sample size" {
  let r = @spanmatch.evaluate_json(
    (
      #|{"mode":"compare","threshold_bps":3000,"samples":[],"bootstrap":true}
    ),
  )
  assert_true(r.contains("TooFewDocuments"))
  let s = @spanmatch.evaluate_json(
    (
      #|{"mode":"compare","threshold_bps":3000,"samples":[]}
    ),
  )
  assert_true(s.contains("\"ok\":true"))
  assert_false(s.contains("\"interval\""))
}

///|
test "explicit spans mode is backwards compatible" {
  assert_eq(
    @spanmatch.evaluate_json(
      "{\"mode\":\"spans\",\"documents\":[],\"threshold_bps\":0}",
    ),
    @spanmatch.evaluate_json("{\"documents\":[],\"threshold_bps\":0}"),
  )
}

///|
test "bootstrap switch only changes the optional interval" {
  let input =
    #|{"mode":"compare","threshold_bps":10000,
    #|"samples":[{"id":"a","size":1,"gold":[{"label":"e","start":0,"stop":1}],"a":[],"b":[{"label":"e","start":0,"stop":1}]},
    #|{"id":"b","size":1,"gold":[{"label":"e","start":0,"stop":1}],"a":[],"b":[{"label":"e","start":0,"stop":1}]}]
  let plain = @spanmatch.review_json(input + "}")
  let off = @spanmatch.review_json(input + ",\"bootstrap\":false}")
  let on = @spanmatch.review_json(input + ",\"bootstrap\":true}")
  assert_true(plain == off)
  guard on
    is {
      "ok": true,
      "interval": { "samples": 2, "delta": 1, "low": 1, "high": 1, .. },
      "report": report,
      ..
    } else {
    fail("expected an interval for two uniformly improved documents")
  }
  assert_true(plain == { "ok": true, "report": report })
}

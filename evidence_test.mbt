///|
fn quote(
  s : String,
  label~ : String = "E",
  prefix~ : String = "",
  suffix~ : String = "",
) -> @spanmatch.Citation {
  { quote: s, label, prefix, suffix, }
}

///|
test "unresolved and repeated claims are kept in the denominator" {
  let text = "记录甲晴天，记录乙晴天。"
  let r = @spanmatch.check_evidence(text, [span(9, 11, label="E")], [
    quote("晴天"),
    quote("雪天"),
    quote("晴天", prefix="乙"),
    quote("晴天", suffix="。"),
    quote("记录甲"),
  ])
  assert_eq(r.counts.tp, 1L)
  assert_eq(r.counts.fp, 4L)
  assert_true(r.rows[0].status is AmbiguousQuote)
  assert_true(r.rows[1].status is MissingQuote)
  assert_true(r.rows[2].status is Exact)
  assert_true(r.rows[3].status is Duplicate)
  assert_true(r.rows[4].status is Unrelated)
  assert_eq(r.rows[0].source.count, 2)
}

///|
test "a nearer wrong label cannot hide a weaker valid match" {
  let r = @spanmatch.check_evidence(
    "广州图书馆东门入口",
    [span(0, 5, label="E"), span(0, 2, label="地点")],
    [quote("广州"), quote("书馆", label="错")],
    threshold_bps=4500,
  )
  assert_true(r.rows[0].status is BelowThreshold)
  assert_eq(r.rows[0].reference, Some(0))
  assert_true(r.rows[1].status is WrongLabel)
  assert_eq(r.missed, [0, 1])
}

///|
test "competition for a single span exposes a rejected but eligible quote" {
  let r = @spanmatch.check_evidence(
    "明晚七点开会",
    [span(0, 4, label="E")],
    [quote("明晚七"), quote("七点")],
    threshold_bps=5000,
  )
  assert_true(r.rows[0].status is Partial)
  assert_true(r.rows[1].status is Competing)
  assert_eq(r.counts.f1(), 2.0 / 3.0)
}

///|
test "repeated anchors are capped without leaking the original evidence" {
  let text = "不要外发".repeat(50)
  let r = @spanmatch.check_evidence(text, [], [quote("不要外发")])
  assert_eq(r.rows[0].source.count, 50)
  assert_eq(r.rows[0].source.ranges.length(), 8)
  assert_eq(r.counts.fp, 1L)
}

///|
test "claims need labels and a valid threshold even without any references" {
  assert_true(
    (Ok(
      @spanmatch.check_evidence("甲", [], [quote("甲")], threshold_bps=10001),
    ) catch {
      e => Err(e)
    })
    is Err(BadThreshold(10001)),
  )
  assert_true(
    (Ok(
      @spanmatch.check_evidence("甲", [], [
        quote("甲"),
        quote("乙", label="  "),
      ]),
    ) catch {
      e => Err(e)
    })
    is Err(EmptyLabel("text", "claim", 1)),
  )
}

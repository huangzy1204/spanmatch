///|
test "overlapping matches, bounded memory, and an empty query" {
  let r = @spanmatch.locate("aaaa", "aa", limit=2)
  assert_eq(r.count, 3)
  assert_eq(r.ranges.length(), 2)
  assert_eq(r.ranges[1].start, 1)
  assert_eq(@spanmatch.locate("aba", "", limit=0).count, 0)
  assert_eq(@spanmatch.locate("aba", "a", limit=-1).count, 2)
  assert_eq(@spanmatch.locate("aba", "a", limit=-1).ranges.length(), 0)
}

///|
test "Chinese, line breaks, astral symbol, and repeated context" {
  let text = "🙂甲原文。\n乙原文。丙原文！"
  let v = @spanmatch.locate(text, "原文", prefix="乙", suffix="。")
  assert_eq(v.count, 1)
  assert_eq(v.ranges[0].start, 7)
  assert_eq(v.ranges[0].stop, 9)
  assert_eq(@spanmatch.locate(text, "原文", suffix="。").count, 2)
  assert_eq(@spanmatch.locate(text, "原文", prefix="甲 ").count, 0)
  assert_eq(@spanmatch.locate("é", "e\u{301}").count, 0)
}

///|
test "fall back through prefixes and include last position" {
  let v = @spanmatch.locate("ababababaccababac", "ababac")
  assert_eq(v.count, 2)
  assert_eq(v.ranges[1].stop, 17)
}

///|
test "repeated 100k-character passage with count only" {
  let text = "甲乙".repeat(50000)
  let v = @spanmatch.locate(text, "乙甲乙", limit=0)
  assert_eq(v.count, 49999)
  assert_true(v.ranges.is_empty())
}

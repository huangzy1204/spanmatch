///|
test "dictionary: nested patterns, suffixes and overlaps propagate in order" {
  let queries = [
    quote("ab"),
    quote("bab"),
    quote("b"),
    quote("baba"),
    quote("abab"),
    quote("x"),
  ]
  let dict = @spanmatch.QuoteSet::new(queries)
  for text in ["aabababa", "ab", "bababa", "", "abababax"] {
    for limit in [-1, 0, 1, 2, 24] {
      let got = dict.find(text, limit~)
      for i, q in queries {
        assert_true(got[i] == @spanmatch.locate(text, q.quote, limit~))
      }
    }
  }
}

///|
test "dictionary: sharing one terminal does not conflate capture boundaries" {
  let queries = [
    quote("汉", suffix="🙂"),
    quote("🙂", prefix="汉"),
    quote("汉🙂"),
    quote("", prefix="汉"),
    quote("🙂", prefix="汉"),
  ]
  let result = @spanmatch.QuoteSet::new(queries).find("A汉🙂B汉🙂")
  assert_eq(result[0].count, 2)
  assert_true(result[0].ranges == [band(1, 2), band(4, 5)])
  assert_true(result[1].ranges == [band(2, 3), band(5, 6)])
  assert_true(result[2].ranges == [band(1, 3), band(4, 6)])
  assert_eq(result[3].count, 0)
  result[1].ranges.clear()
  assert_eq(result[4].ranges.length(), 2)
}

///|
test "dictionary: count-only mode, no accidental state across documents" {
  let queries = Array::makei(80, i => quote("甲".repeat(i + 1)))
  let d = @spanmatch.QuoteSet::new(queries)
  queries.clear()
  let counts = d.find("甲".repeat(30000), limit=0)
  for i, r in counts {
    assert_eq(r.count, 30000 - i)
    assert_true(r.ranges.is_empty())
  }
  assert_true(d.find("甲甲")[0].ranges == [band(0, 1), band(1, 2)])
  assert_true(@spanmatch.QuoteSet::new([]).find("abc").is_empty())
}

///|
test "dictionary: exhaustive substring queries against independent KMP" {
  let words = [""]
  for _ in 0..<4 {
    let old = words.copy()
    for word in old {
      for code in ["a", "中", "🙂"] {
        words.push(word + code)
      }
    }
  }
  let probes = words.map(w => quote(w))
  probes.push(quote("中", prefix="a", suffix="🙂"))
  probes.push(quote("🙂", suffix="a"))
  let dict = @spanmatch.QuoteSet::new(probes)
  for word in words {
    let text = "🙂a" + word + "a中🙂a"
    let answers = dict.find(text, limit=3)
    for i, q in probes {
      let expected = @spanmatch.locate(
        text,
        q.quote,
        prefix=q.prefix,
        suffix=q.suffix,
        limit=3,
      )
      assert_true(expected == answers[i])
    }
  }
}

///|
test "dictionary: many different quotes in a long Chinese paragraph" {
  let blocks = Array::makei(400, i => "证据[\{i}]。")
  let text = "原文".repeat(50000) + blocks.join("")
  let all = @spanmatch.QuoteSet::new(blocks.map(x => quote(x))).find(
    text,
    limit=1,
  )
  let mut at = 100000
  for i, x in blocks {
    assert_eq(all[i].count, 1)
    assert_true(all[i].ranges == [band(at, at + x.char_length())])
    at += x.char_length()
  }
}

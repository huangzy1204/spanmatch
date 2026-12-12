///|
fn band(a : Int32, b : Int32) -> @spanmatch.Interval {
  { start: a, stop: b, }
}

///|
test "one covered character inside a long leak is not a successful span" {
  let r = @spanmatch.audit_redaction(12, [band(2, 10)], [band(4, 5)])
  assert_eq(r.counts.tp, 1L)
  assert_eq(r.counts.fn_count, 7L)
  assert_true(r.missed == [band(2, 4), band(5, 10)])
}

///|
test "overlap, adjacency, duplicate and crossing masks are not double counted" {
  let r = @spanmatch.audit_redaction(
    16,
    [band(7, 9), band(2, 5), band(4, 6), band(9, 11)],
    [band(1, 14), band(1, 14)],
  )
  assert_true(r.covered == [band(2, 6), band(7, 11)])
  assert_true(r.overmasked == [band(1, 2), band(6, 7), band(11, 14)])
  assert_eq(r.counts.tp, 8L)
  assert_eq(r.counts.fp, 5L)
  assert_true(r.missed.is_empty())
}

///|
test "mask preview uses code points and preserves untouched text" {
  let r = @spanmatch.masked_text("名🙂字：甲乙丙", [
    band(4, 6),
    band(1, 2),
  ])
  assert_eq(r, "名█字：██丙")
  assert_true(
    (Ok(@spanmatch.masked_text("中", [band(1, 2)])) catch { e => Err(e) })
    is Err(BadRange(_, _, _, _, _)),
  )
  assert_eq(@spanmatch.masked_text("", []), "")
}

///|
test "large sparse numeric domains without allocating the whole extent" {
  let r = @spanmatch.audit_redaction(2147483647, [band(0, 2147483647)], [
    band(1, 2147483646),
  ])
  assert_eq(r.counts.tp, 2147483645L)
  assert_eq(r.counts.fn_count, 2L)
  assert_true(
    (Ok(@spanmatch.audit_redaction(-1, [], [])) catch { e => Err(e) })
    is Err(BadSize(_, _)),
  )
}

///|
test "all 4096 pairs of 6-position masks agree with pointwise oracle" {
  fn runs(n : Int32) -> Array[@spanmatch.Interval] {
    let xs = []
    for i in 0..<6 {
      if ((n >> i) & 1) == 1 {
        xs.push(band(i, i + 1))
      }
    }
    xs.rev()
  }
  fn bits(xs : Array[@spanmatch.Interval]) -> Int32 {
    let mut x = 0
    for r in xs {
      for i in r.start..<r.stop {
        x = x | (1 << i)
      }
    }
    x
  }
  for a in 0..<64 {
    for b in 0..<64 {
      let r = @spanmatch.audit_redaction(6, runs(a), runs(b))
      assert_eq(bits(r.missed), a & (63 - b))
      assert_eq(bits(r.overmasked), b & (63 - a))
      assert_eq(bits(r.covered), a & b)
      assert_eq(r.counts.tp, (a & b).popcnt().to_int64())
    }
  }
}

///|
/// Text-free intervals. The counts here measure positions, not span matches.
#derive(Eq, Debug, ToJson)
pub(all) struct Coverage {
  missed : Array[Interval]
  overmasked : Array[Interval]
  covered : Array[Interval]
  counts : Counts
}

///|
fn union_intervals(
  size : Int32,
  ranges : Array[Interval],
  side : String,
) -> Array[Interval] raise SpanError {
  guard size >= 0 else { raise BadSize("coverage", size) }
  let sorted = ranges.copy()
  for i, x in sorted {
    guard x.start >= 0 && x.start < x.stop && x.stop <= size else {
      raise BadRange("coverage", side, i, x.start, x.stop)
    }
  }
  sorted.sort_by_key(x => (x.start, x.stop))
  let result : Array[Interval] = []
  for x in sorted {
    if result.last() is Some(prev) && prev.stop >= x.start {
      result[result.length() - 1] = {
        start: prev.start,
        stop: prev.stop.max(x.stop),
      }
    } else {
      result.push(x)
    }
  }
  result
}

///|
/// Split each disjoint source run by the disjoint cutters. A cutter which
/// crosses a gap may consume multiple runs and must stay in the cursor.
fn split_runs(
  runs : Array[Interval],
  cutters : Array[Interval],
) -> (Array[Interval], Array[Interval]) {
  let remaining : Array[Interval] = []
  let common : Array[Interval] = []
  let mut j = 0
  for r in runs {
    let mut at = r.start
    while j < cutters.length() && cutters[j].start < r.stop {
      let c = cutters[j]
      if c.stop <= at {
        j += 1
        continue
      }
      if at < c.start {
        remaining.push({ start: at, stop: c.start, })
      }
      let next = c.stop.min(r.stop)
      common.push({ start: c.start.max(at), stop: next, })
      at = next
      if c.stop > r.stop {
        break
      }
      j += 1
    }
    if at < r.stop {
      remaining.push({ start: at, stop: r.stop, })
    }
  }
  (remaining, common)
}

///|
fn measure(xs : Array[Interval]) -> Int64 {
  xs.fold(init=0L, (a, b) => a + (b.stop - b.start).to_int64())
}

///|
/// Compare unions, so duplicates cannot double-count either side. No original
/// characters, names or labels enter the audit report.
pub fn audit_redaction(
  size : Int32,
  expected : Array[Interval],
  actual : Array[Interval],
) -> Coverage raise SpanError {
  let gold = union_intervals(size, expected, "expected")
  let masks = union_intervals(size, actual, "actual")
  let (missed, covered) = split_runs(gold, masks)
  let (overmasked, _) = split_runs(masks, gold)
  let counts : Counts = {
    tp: measure(covered),
    fp: measure(overmasked),
    fn_count: measure(missed),
  }
  { missed, overmasked, covered, counts, }
}

///|
/// A local, codepoint-preserving preview. Only the supplied ranges are
/// replaced. This function does not discover personal information.
pub fn masked_text(
  text : String,
  ranges : Array[Interval],
) -> String raise SpanError {
  let masks = union_intervals(text.char_length(), ranges, "mask")
  let out = StringBuilder()
  let mut p = 0
  let mut i = 0
  for c in text {
    if p < masks.length() && masks[p].stop <= i {
      p += 1
    }
    if p < masks.length() && masks[p].start <= i {
      out.write_char('█')
    } else {
      out.write_char(c)
    }
    i += 1
  }
  out.to_string()
}

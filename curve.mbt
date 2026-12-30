///|
/// First integer IoU threshold with these micro counts. The last point
/// applies through 10000 (exact matching), other points to the next minus 1.
#derive(Eq, Debug, ToJson)
pub(all) struct ThresholdPoint {
  threshold_bps : Int32
  counts : Counts
}

///|
/// As the threshold rises, candidate edges only disappear. Maximum
/// cardinality is therefore monotone, even when the selected pairs change.
/// At most 14 levels of recursion cover all 10001 integer thresholds.
fn collect_drops(
  doc : Document,
  lo : Int32,
  hi : Int32,
  left : Array[Hit],
  right_count : Int32,
  drops : Map[Int32, Int64],
) -> Unit {
  let count = left.length()
  if count == right_count {
    return
  }
  // The current assignment is a certificate of feasibility up to its
  // weakest edge. Do not spend a matching pass inside that plateau.
  let certified = left
    .fold(init=hi - 1, (limit, edge) => {
      let last = (edge.overlap.to_int64() * 10000L / edge.union_size.to_int64()).to_int()
      limit.min(last)
    })
    .max(lo)
  if certified + 1 == hi {
    drops[hi] = drops.get_or_default(hi, 0L) + (count - right_count).to_int64()
    return
  }
  let mid = certified + (hi - certified) / 2
  let pairs = solve(doc, mid)
  collect_drops(doc, certified, mid, left, pairs.length(), drops)
  collect_drops(doc, mid, hi, pairs, right_count, drops)
}

///|
/// All changes in micro precision, recall and F1 across the full IoU
/// threshold domain. Results always start at zero (positive overlap).
/// Validate once, search within documents independently, then merge equal
/// change points. A constant score does not imply constant pair identities.
pub fn threshold_curve(
  documents : Array[Document],
) -> Array[ThresholdPoint] raise SpanError {
  let strict = evaluate(documents)
  let drops : Map[Int32, Int64] = Map([])
  let mut total = 0L
  for i, doc in documents {
    let exact_count = strict.documents[i].hits.length()
    if exact_count == doc.gold.length().min(doc.predicted.length()) {
      total += exact_count.to_int64()
      continue
    }
    let first = solve(doc, 0)
    total += first.length().to_int64()
    collect_drops(doc, 0, 10000, first, exact_count, drops)
  }
  let g = strict.micro.tp + strict.micro.fn_count
  let p = strict.micro.tp + strict.micro.fp
  fn point(t : Int32, matches : Int64) -> ThresholdPoint {
    {
      threshold_bps: t,
      counts: { tp: matches, fp: p - matches, fn_count: g - matches, },
    }
  }
  let result = [point(0, total)]
  let steps = drops.keys().to_array()
  steps.sort()
  for t in steps {
    total -= drops.at(t)
    result.push(point(t, total))
  }
  result
}

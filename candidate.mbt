///|
/// Match identical triples by input order in expected linear time. Keeping all
/// indices (not just one per key) preserves duplicate detections.
fn exact(doc : Document) -> Array[Hit] {
  let pool : Map[(String, Int32, Int32), Array[Int32]] = Map([])
  for k in 0..<doc.predicted.length() {
    let i = doc.predicted.length() - 1 - k
    let s = doc.predicted[i]
    pool.get_or_init((s.label, s.start, s.stop), () => []).push(i)
  }
  let hits = []
  for i, s in doc.gold {
    if pool.get((s.label, s.start, s.stop)) is Some(ids) {
      if ids.pop() is Some(j) {
        let n = s.stop - s.start
        hits.push({
          gold: i,
          predicted: j,
          overlap: n,
          union_size: n,
          iou_ppm: 1000000,
        })
      }
    }
  }
  hits
}

///|
/// On a new start, scan only the opposite active set. Every visited interval
/// either expires forever or makes one overlap pair, even when it fails IoU.
fn meet(
  here : Int32,
  at : Int32,
  is_gold : Bool,
  active : Array[Int32],
  doc : Document,
  threshold : Int32,
  edges : Array[Array[Hit]],
) -> Unit {
  let mut keep = 0
  for k in 0..<active.length() {
    let other = active[k]
    let i = if is_gold { here } else { other }
    let j = if is_gold { other } else { here }
    let a = doc.gold[i]
    let b = doc.predicted[j]
    let overlap = a.stop.min(b.stop) - at
    if overlap <= 0 {
      continue
    }
    active[keep] = other
    keep += 1
    let union_size = a.stop.max(b.stop) - a.start.min(b.start)
    // Do not compare rounded floats. No 32-bit product is formed.
    if overlap.to_int64() * 10000L >=
      union_size.to_int64() * threshold.to_int64() {
      let iou_ppm = (overlap.to_int64() * 1000000L / union_size.to_int64()).to_int()
      edges[i].push({ gold: i, predicted: j, overlap, union_size, iou_ppm, })
    }
  }
  active.truncate(keep)
}

///|
/// Event order resolves coincident starts exactly once. Clearing active sets on
/// label change prevents cross-label overlap work.
fn sweep(doc : Document, threshold : Int32) -> Array[Array[Hit]] {
  let events : Array[(String, Int32, Int32, Int32)] = []
  for i, a in doc.gold {
    events.push((a.label, a.start, 0, i))
  }
  for j, b in doc.predicted {
    events.push((b.label, b.start, 1, j))
  }
  events.sort()
  let edges = Array::makei(doc.gold.length(), _ => [])
  let left = []
  let right = []
  let mut label = ""
  for event in events {
    let (name, start, side, at) = event
    if label != name {
      label = name
      left.clear()
      right.clear()
    }
    if side == 0 {
      meet(at, start, true, right, doc, threshold, edges)
      left.push(at)
    } else {
      meet(at, start, false, left, doc, threshold, edges)
      right.push(at)
    }
  }
  edges
}

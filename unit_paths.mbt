///|
/// Implicit residual arcs for components with unit capacities.
/// We store integral path costs in binary64: even Int32::MAX_VALUE edges
/// times 1,000,000 are below 2^53. This avoids boxed Int64 on JS without
/// changing any threshold comparison or rounding a path cost.
/// State shared across disjoint components. 'left' maps a reference to its
/// assigned prediction. 'owner' stores the actual matched edge in reverse.
priv struct UnitPaths {
  edges : Array[Array[Hit]]
  left : Array[Int32]
  owner : Array[Hit?]
  cost_l : Array[Double]
  cost_r : Array[Double]
  queued : Array[Bool]
  previous : Array[Hit?]
}

///|
const UNREACHED : Double = 1.0e30

///|
/// A queue-based Bellman-Ford on the alternating residual graph. Forward
/// edges cost -IoU; removing an existing pair costs +IoU. By induction the
/// current flow is optimal for its cardinality, so no negative cycle exists.
/// Stop only when no augmenting path exists, even if a path has positive cost.
fn UnitPaths::augment(
  self : UnitPaths,
  gs : Array[Int32],
  ps : Array[Int32],
) -> Bool {
  let todo = []
  for g in gs {
    if self.left[g] == -1 {
      self.cost_l[g] = 0.0
      self.queued[g] = true
      todo.push(g)
    } else {
      self.cost_l[g] = UNREACHED
    }
  }
  for p in ps {
    self.cost_r[p] = UNREACHED
    self.previous[p] = None
  }
  let mut head = 0
  while head < todo.length() {
    let g = todo[head]
    head += 1
    self.queued[g] = false
    for e in self.edges[g] {
      let p = e.predicted
      if self.left[g] == p {
        continue
      }
      let cost = self.cost_l[g] - e.iou_ppm.to_double()
      if cost >= self.cost_r[p] {
        continue
      }
      self.cost_r[p] = cost
      self.previous[p] = Some(e)
      if self.owner[p] is Some(rev) {
        let prev_g = rev.gold
        let alt = cost + rev.iou_ppm.to_double()
        if alt < self.cost_l[prev_g] {
          self.cost_l[prev_g] = alt
          if !self.queued[prev_g] {
            todo.push(prev_g)
            self.queued[prev_g] = true
          }
        }
      }
    }
  }
  let mut best = -1
  let mut least = UNREACHED
  for p in ps {
    if self.owner[p] is None && self.cost_r[p] < least {
      best = p
      least = self.cost_r[p]
    }
  }
  if best == -1 {
    return false
  }
  while best != -1 {
    // Every reachable prediction acquired a predecessor on relaxation.
    let e = self.previous[best].unwrap()
    let old = self.left[e.gold]
    self.left[e.gold] = best
    self.owner[best] = Some(e)
    best = old
  }
  true
}

///|
fn UnitPaths::new(edges : Array[Array[Hit]], predictions : Int32) -> UnitPaths {
  let n = edges.length()
  {
    edges,
    left: Array::make(n, -1),
    owner: Array::make(predictions, None),
    cost_l: Array::make(n, UNREACHED),
    cost_r: Array::make(predictions, UNREACHED),
    queued: Array::make(n, false),
    previous: Array::make(predictions, None),
  }
}

///|
fn UnitPaths::match_group(
  self : UnitPaths,
  gs : Array[Int32],
  ps : Array[Int32],
  gold : SpanGroups,
  predicted : SpanGroups,
  output : Array[Hit],
) -> Unit {
  gs.sort()
  ps.sort()
  for _ in 0..<gs.length().min(ps.length()) {
    if !self.augment(gs, ps) {
      break
    }
  }
  for g in gs {
    let p = self.left[g]
    if p >= 0 {
      expand(gold, predicted, self.owner[p].unwrap(), 1, output)
    }
  }
}

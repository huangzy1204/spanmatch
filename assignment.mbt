///|
/// State shared across disjoint components. 'left' maps a reference to its
/// assigned prediction. 'owner' stores the actual matched edge in reverse.
priv struct Assignment {
  edges : Array[Array[Hit]]
  left : Array[Int32]
  owner : Array[Hit?]
  cost_l : Array[Int64]
  cost_r : Array[Int64]
  queued : Array[Bool]
  previous : Array[Hit?]
}

///|
const INF : Int64 = 9000000000000000000L

///|
/// A queue-based Bellman-Ford on the alternating residual graph. Forward
/// edges cost -IoU; removing an existing pair costs +IoU. By induction the
/// current flow is optimal for its cardinality, so no negative cycle exists.
/// Stop only when no augmenting path exists, even if a path has positive cost.
fn Assignment::augment(
  self : Assignment,
  gs : Array[Int32],
  ps : Array[Int32],
) -> Bool {
  let todo = []
  for g in gs {
    if self.left[g] == -1 {
      self.cost_l[g] = 0L
      self.queued[g] = true
      todo.push(g)
    } else {
      self.cost_l[g] = INF
    }
  }
  for p in ps {
    self.cost_r[p] = INF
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
      let cost = self.cost_l[g] - e.iou_ppm.to_int64()
      if cost >= self.cost_r[p] {
        continue
      }
      self.cost_r[p] = cost
      self.previous[p] = Some(e)
      if self.owner[p] is Some(rev) {
        let prev_g = rev.gold
        let alt = cost + rev.iou_ppm.to_int64()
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
  let mut least = INF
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
/// First split by connectivity. Disjoint pairs in a long document never pay
/// for the dense case. Components, neighbours and ties use input-index order.
fn solve(edges : Array[Array[Hit]], predictions : Int32) -> Array[Hit] {
  let n = edges.length()
  let incoming : Array[Array[Int32]] = Array::makei(predictions, _ => [])
  for row in edges {
    row.sort_by_key(e => e.predicted)
    for e in row {
      incoming[e.predicted].push(e.gold)
    }
  }
  let state : Assignment = {
    edges,
    left: Array::make(n, -1),
    owner: Array::make(predictions, None),
    cost_l: Array::make(n, INF),
    cost_r: Array::make(predictions, INF),
    queued: Array::make(n, false),
    previous: Array::make(predictions, None),
  }
  let used_g = Array::make(n, false)
  let used_p = Array::make(predictions, false)
  for root in 0..<n {
    if used_g[root] || edges[root].is_empty() {
      continue
    }
    // Fast path for isolated pairs.
    if edges[root].length() == 1 &&
      incoming[edges[root][0].predicted].length() == 1 {
      let e = edges[root][0]
      state.owner[e.predicted] = Some(e)
      state.left[root] = e.predicted
      continue
    }
    let gs = [root]
    let ps = []
    used_g[root] = true
    let mut k = 0
    while k < gs.length() {
      let u = gs[k]
      k += 1
      for e in edges[u] {
        let p = e.predicted
        if used_p[p] {
          continue
        }
        used_p[p] = true
        ps.push(p)
        for g in incoming[p] {
          if !used_g[g] {
            used_g[g] = true
            gs.push(g)
          }
        }
      }
    }
    gs.sort()
    ps.sort()
    for _ in 0..<gs.length().min(ps.length()) {
      if !state.augment(gs, ps) {
        break
      }
    }
  }
  let result = []
  for p in state.left {
    if p != -1 {
      result.push(state.owner[p].unwrap())
    }
  }
  result
}

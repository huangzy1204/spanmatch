///|
/// Equal spans have equal neighbours and weights. Give one vertex the
/// multiplicity of the span and expand only the final integral flow.
priv struct SpanGroups {
  reps : Array[Span]
  members : Array[Array[Int32]]
  cursor : Array[Int32]
}

///|
fn SpanGroups::new(xs : Array[Span]) -> SpanGroups {
  // Assign vertices by semantic signature, never by first occurrence. Both
  // solvers visit equal-cost candidates in vertex order. Only copies within
  // one signature use input order, to restore the caller's original indices.
  let by_key : Map[(String, Int32, Int32), Array[Int32]] = Map([])
  for i, s in xs {
    by_key.get_or_init((s.label, s.start, s.stop), () => []).push(i)
  }
  let keys = by_key.keys().to_array()
  keys.sort()
  let members = keys.map(k => by_key.at(k))
  let reps = members.map(ids => xs[ids[0]])
  { reps, members, cursor: Array::make(reps.length(), 0), }
}

///|
fn SpanGroups::take(self : SpanGroups, g : Int32) -> Int32 {
  let k = self.cursor[g]
  self.cursor[g] = k + 1
  self.members[g][k]
}

///|
fn expand(
  g : SpanGroups,
  p : SpanGroups,
  e : Hit,
  flow : Int32,
  out : Array[Hit],
) -> Unit {
  for _ in 0..<flow {
    out.push({ ..e, gold: g.take(e.gold), predicted: p.take(e.predicted), })
  }
}

///|
priv struct Arc {
  to : Int32
  reverse : Int32
  cost : Int64
  mut residual : Int32
}

///|
priv struct Network {
  adj : Array[Array[Arc]]
  prev : Array[Int32]
  arc : Array[Int32]
  cost : Array[Int64]
  pending : Array[Bool]
}

///|
const INF : Int64 = 9000000000000000000L

///|
fn Network::new(n : Int32) -> Network {
  {
    adj: Array::makei(n, _ => []),
    prev: Array::make(n, -1),
    arc: Array::make(n, -1),
    cost: Array::make(n, INF),
    pending: Array::make(n, false),
  }
}

///|
/// The reverse edge starts with zero capacity. Its residual capacity is
/// the current flow, including any later cancellation by a cheaper path.
fn Network::connect(
  self : Network,
  u : Int32,
  v : Int32,
  capacity : Int32,
  cost : Int64,
) -> Arc {
  let forward : Arc = {
    to: v,
    reverse: self.adj[v].length(),
    cost,
    residual: capacity,
  }
  let back : Arc = {
    to: u,
    reverse: self.adj[u].length(),
    cost: -cost,
    residual: 0,
  }
  self.adj[u].push(forward)
  self.adj[v].push(back)
  back
}

///|
/// A queue-based Bellman-Ford pass on the residual network. All previous
/// flows were minimum-cost at their cardinality, so no improving residual
/// cycle exists. Strict relaxation also gives stable tie-breaking.
fn Network::augment(self : Network, source : Int32, sink : Int32) -> Bool {
  self.cost.fill(INF)
  self.cost[source] = 0L
  let todo = [source]
  let mut head = 0
  while head < todo.length() {
    let u = todo[head]
    head += 1
    self.pending[u] = false
    for j, e in self.adj[u] {
      let v = e.to
      if e.residual == 0 || v == source {
        continue
      }
      let next = self.cost[u] + e.cost
      if next >= self.cost[v] {
        continue
      }
      self.cost[v] = next
      self.prev[v] = u
      self.arc[v] = j
      if !self.pending[v] && v != sink {
        todo.push(v)
        self.pending[v] = true
      }
    }
  }
  if self.cost[sink] == INF {
    return false
  }
  // Push the whole bottleneck, even for a positive-cost augmenting path:
  // matching another reference takes priority over aggregate IoU.
  let mut amount = 2147483647
  let mut v = sink
  while v != source {
    let u = self.prev[v]
    amount = amount.min(self.adj[u][self.arc[v]].residual)
    v = u
  }
  v = sink
  while v != source {
    let u = self.prev[v]
    let e = self.adj[u][self.arc[v]]
    e.residual -= amount
    self.adj[v][e.reverse].residual += amount
    v = u
  }
  true
}

///|
/// An isolated connected component can be solved independently of all others.
fn assign_component(
  gold : SpanGroups,
  predicted : SpanGroups,
  rows : Array[Array[Hit]],
  gs : Array[Int32],
  ps : Array[Int32],
  p_index : Array[Int32],
  output : Array[Hit],
) -> Unit {
  gs.sort()
  ps.sort()
  let source = gs.length() + ps.length()
  let sink = source + 1
  let net = Network::new(sink + 1)
  let flows : Array[(Hit, Arc)] = []
  for j, p in ps {
    let v = gs.length() + j
    p_index[p] = v
    ignore(net.connect(v, sink, predicted.members[p].length(), 0L))
  }
  for i, g in gs {
    let n = gold.members[g].length()
    ignore(net.connect(source, i, n, 0L))
    for edge in rows[g] {
      let p = edge.predicted
      let cap = n.min(predicted.members[p].length())
      let flow = net.connect(i, p_index[p], cap, -edge.iou_ppm.to_int64())
      flows.push((edge, flow))
    }
  }
  while net.augment(source, sink) {

  }
  for pair in flows {
    let (edge, flow) = pair
    expand(gold, predicted, edge, flow.residual, output)
  }
}

///|
/// Build edges on unique signatures only. Expand to original indices in
/// deterministic order; a repeated prediction is still a separate detection.
fn solve(doc : Document, threshold : Int32) -> Array[Hit] {
  if doc.gold.is_empty() || doc.predicted.is_empty() {
    return []
  }
  let g = SpanGroups::new(doc.gold)
  let p = SpanGroups::new(doc.predicted)
  let edges = sweep({ ..doc, gold: g.reps, predicted: p.reps, }, threshold)
  let incoming : Array[Array[Int32]] = Array::makei(p.reps.length(), _ => [])
  for row in edges {
    row.sort_by_key(e => e.predicted)
    for e in row {
      incoming[e.predicted].push(e.gold)
    }
  }
  let seen_g = Array::make(g.reps.length(), false)
  let seen_p = Array::make(p.reps.length(), false)
  let p_index = Array::make(p.reps.length(), 0)
  let hits = []
  let mut units : UnitPaths? = None
  for root, row in edges {
    if seen_g[root] || row.is_empty() {
      continue
    }
    if row.length() == 1 && incoming[row[0].predicted].length() == 1 {
      let n = g.members[root].length().min(p.members[row[0].predicted].length())
      expand(g, p, row[0], n, hits)
      continue
    }
    let gs = [root]
    let ps = []
    seen_g[root] = true
    let mut i = 0
    while i < gs.length() {
      let u = gs[i]
      i += 1
      for e in edges[u] {
        let j = e.predicted
        if seen_p[j] {
          continue
        }
        seen_p[j] = true
        ps.push(j)
        for v in incoming[j] {
          if !seen_g[v] {
            seen_g[v] = true
            gs.push(v)
          }
        }
      }
    }
    if gs.all(i => g.members[i].length() == 1) &&
      ps.all(j => p.members[j].length() == 1) {
      // Create this workspace once. Components have disjoint indices.
      if units is None {
        units = Some(UnitPaths::new(edges, p.reps.length()))
      }
      units.unwrap().match_group(gs, ps, g, p, hits)
    } else {
      assign_component(g, p, edges, gs, ps, p_index, hits)
    }
  }
  hits.sort_by_key(e => e.gold)
  hits
}

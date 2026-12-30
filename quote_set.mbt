///|
/// An immutable trie. Each state represents one prefix of a pattern.
priv struct AnchorState {
  children : Map[Char, Int32]
  mut fail : Int32
}

///|
fn AnchorState::empty() -> AnchorState {
  { children: Map([]), fail: 0, }
}

///|
/// The same literal can locate different slices: ("a", "bc") vs ("ab", "c").
priv struct Capture {
  terminal : Int32
  trailer : Int32
  width : Int32
}

///|
/// A reusable dictionary of exact Unicode quotes with adjacent context.
/// Build once, then call `find` for each source. Queries retain input order.
/// Labels play no role in localization. The dictionary holds no source text.
struct QuoteSet {
  states : Array[AnchorState]
  order : Array[Int32]
  captures : Array[Capture]
}

///|
fn follow(states : Array[AnchorState], from : Int32, c : Char) -> Int32 {
  let mut at = from
  while at != 0 {
    match states[at].children.get(c) {
      Some(next) => return next
      None => at = states[at].fail
    }
  }
  states[0].children.get_or_default(c, 0)
}

///|
/// Compile an Aho-Corasick automaton over prefix + quote + suffix. The
/// failure links are built breadth first, so a parent always exists first.
pub fn QuoteSet::new(queries : Array[Citation]) -> QuoteSet {
  let states = [AnchorState::empty()]
  let captures : Array[Capture] = []
  for q in queries {
    if q.quote.is_empty() {
      captures.push({ terminal: 0, trailer: 0, width: 0, })
      continue
    }
    let mut at = 0
    for part in [q.prefix, q.quote, q.suffix] {
      for c in part {
        at = states[at].children.get_or_init(c, () => {
          let i = states.length()
          states.push(AnchorState::empty())
          i
        })
      }
    }
    captures.push({
      terminal: at,
      trailer: q.suffix.char_length(),
      width: q.quote.char_length(),
    })
  }
  let order = states[0].children.values().to_array()
  let mut i = 0
  while i < order.length() {
    let u = order[i]
    i += 1
    for c, v in states[u].children {
      states[v].fail = follow(states, states[u].fail, c)
      order.push(v)
    }
  }
  { states, order, captures, }
}

///|
/// Merge the earliest end positions of two disjoint occurrence streams.
/// Once the prefix is full, its tail can never enter a parent's top-k.
fn merge_ends(
  a : Array[Int32],
  b : Array[Int32],
  limit : Int32,
) -> Array[Int32] {
  if a.is_empty() {
    return b
  }
  if b.is_empty() || (a.length() == limit && a[limit - 1] < b[0]) {
    return a
  }
  let mut i = 0
  let mut j = 0
  let merged = []
  while merged.length() < limit && (i < a.length() || j < b.length()) {
    if j >= b.length() || (i < a.length() && a[i] < b[j]) {
      merged.push(a[i])
      i += 1
    } else {
      merged.push(b[j])
      j += 1
    }
  }
  merged
}

///|
/// Locate all queries in one scan. Report exact counts including overlapping
/// matches, retaining at most `limit` offsets per query (zero for count-only).
/// Work after construction is O(text length + states * (1 + limit) + output)
/// for expected constant-time character lookup.
pub fn QuoteSet::find(
  self : QuoteSet,
  text : String,
  limit~ : Int32 = 16,
) -> Array[Occurrences] {
  if self.captures.is_empty() {
    return []
  }
  let keep = limit.max(0)
  let counts = Array::make(self.states.length(), 0)
  let ends : Array[Array[Int32]] = Array::makei(self.states.length(), _ => [])
  let mut at = 0
  let mut pos = 0
  for c in text {
    at = follow(self.states, at, c)
    pos += 1
    if at != 0 {
      counts[at] += 1
      if ends[at].length() < keep {
        ends[at].push(pos)
      }
    }
  }
  // Each character contributes exactly once to its longest matching prefix.
  // Reverse BFS propagates those visits to every suffix without enumerating
  // the full (potentially quadratic) output of nested patterns.
  for v in self.order.rev_iter() {
    let parent = self.states[v].fail
    if parent != 0 && counts[v] > 0 {
      counts[parent] += counts[v]
      if keep > 0 {
        ends[parent] = merge_ends(ends[parent], ends[v], keep)
      }
    }
  }
  self.captures.map(q => {
    let ranges : Array[Interval] = ends[q.terminal].map(end => {
      let stop = end - q.trailer
      { start: stop - q.width, stop, }
    })
    { count: counts[q.terminal], ranges, }
  })
}

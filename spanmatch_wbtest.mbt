///|
/// Exhaustive equivalence with exact() checks both paths on duplicated keys.
test "threshold 10000 agrees across hash and sweep on every pair in [0,3]" {
  let spans = []
  for a in 0..<3 {
    for b in (a + 1)..<=3 {
      spans.push(Span::{ start: a, stop: b, label: "L", })
    }
  }
  for a in spans {
    for b in spans {
      for c in spans {
        for d in spans {
          let doc : Document = {
            id: "x",
            size: 3,
            gold: [a, b],
            predicted: [c, d],
          }
          assert_true(exact(doc) == solve(sweep(doc, 10000), 2))
        }
      }
    }
  }
}

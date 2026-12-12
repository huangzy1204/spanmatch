///|
/// Percentile endpoints for the change in micro F1. The same sampled indices
/// are used for both models on every draw.
#derive(Eq, Debug, ToJson)
pub(all) struct PairedInterval {
  delta : Double
  low : Double
  high : Double
  seed : Int32
  draws : Int32
  samples : Int32
}

///|
#derive(Eq, Debug, ToJson)
pub(all) suberror ResampleError {
  TooFewDocuments(Int32)
  InvalidDraws(Int32)
}

///|
fn plus(a : Counts, b : Counts) -> Counts {
  { tp: a.tp + b.tp, fp: a.fp + b.fp, fn_count: a.fn_count + b.fn_count, }
}

///|
/// Re-sample whole documents, not spans or already averaged F1s. The
/// 2.5th / 97.5th percentiles use nearest rank (ranks start at one).
pub fn paired_bootstrap(
  comparison : Comparison,
  draws~ : Int32 = 1000,
  seed~ : Int32 = 20261212,
) -> PairedInterval raise ResampleError {
  let docs = comparison.documents
  let n = docs.length()
  guard n >= 2 else { raise TooFewDocuments(n) }
  guard 100 <= draws && draws <= 100000 else { raise InvalidDraws(draws) }
  let raw = Bytes::makei(32, i => {
    if i < 4 {
      ((seed >> (8 * i)) & 255).to_byte()
    } else {
      (31 * i % 256).to_byte()
    }
  })
  let rng = @random.Rand::chacha8(seed=raw)
  let changes = []
  let empty = Tally::zero().counts()
  for _ in 0..<draws {
    let mut a = empty
    let mut b = empty
    for _ in 0..<n {
      let pair = docs[rng.int(limit=n)].change
      a = plus(a, pair.a)
      b = plus(b, pair.b)
    }
    changes.push(b.f1() - a.f1())
  }
  changes.sort()
  let low = changes[(draws + 39) / 40 - 1]
  let high = changes[(draws * 39 + 39) / 40 - 1]
  { delta: comparison.micro.delta_f1, low, high, seed, draws, samples: n, }
}

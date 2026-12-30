///|
/// Both systems must share a document and reference set. Pairing in the schema
/// prevents accidental row-wise comparison across shuffled input collections.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct PairInput {
  id : String
  size : Int32
  gold : Array[Span]
  a : Array[Span]
  b : Array[Span]
}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct Change {
  a : Counts
  b : Counts
  delta_f1 : Double
}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct PairedDocument {
  id : String
  change : Change
  gained : Array[Int32]
  lost : Array[Int32]
  both_missed : Array[Int32]
  extra_a : Array[Int32]
  extra_b : Array[Int32]
}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct LabelChange {
  label : String
  change : Change
}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct Comparison {
  threshold_bps : Int32
  micro : Change
  improved : Int32
  unchanged : Int32
  regressed : Int32
  documents : Array[PairedDocument]
  labels : Array[LabelChange]
}

///|
fn change_of(a : Counts, b : Counts) -> Change {
  { a, b, delta_f1: b.f1() - a.f1(), }
}

///|
/// Indices and counts are per document. With Int32-sized arrays, tp times
/// (gold + predictions) fits in Int64. Handle 0/0 as zero before multiplying.
fn trend(d : Change) -> Int32 {
  let a = d.a
  let b = d.b
  if a.tp == 0L || b.tp == 0L {
    return b.tp.compare(a.tp)
  }
  let g = a.tp + a.fn_count
  (b.tp * (g + a.tp + a.fp)).compare(a.tp * (g + b.tp + b.fp))
}

///|
/// Label validation errors with the originating system before projecting both
/// arrays onto a single shared reference, for point scores and curves alike.
fn paired_documents(
  samples : Array[PairInput],
) -> (Array[Document], Array[Document]) raise SpanError {
  fn side(t : PairInput, predicted : Array[Span]) -> Document {
    { id: t.id, size: t.size, gold: t.gold, predicted, }
  }
  for s in samples {
    if s.size >= 0 {
      validate_spans(s.id, "a", s.size, s.a)
      validate_spans(s.id, "b", s.size, s.b)
    }
  }
  (samples.map(s => side(s, s.a)), samples.map(s => side(s, s.b)))
}

///|
/// Positive deltas mean B scored better. Indices of gained and lost items
/// refer to the shared gold array. Each extra list indexes its own prediction.
pub fn compare_models(
  samples : Array[PairInput],
  threshold_bps~ : Int32 = 10000,
) -> Comparison raise SpanError {
  let (left_docs, right_docs) = paired_documents(samples)
  let a = evaluate(left_docs, threshold_bps~)
  let b = evaluate(right_docs, threshold_bps~)
  let mut improved = 0
  let mut regressed = 0
  let documents = []
  for i, sample in samples {
    let left = a.documents[i]
    let right = b.documents[i]
    let change = change_of(left.counts, right.counts)
    let order = trend(change)
    if order > 0 {
      improved += 1
    } else if order < 0 {
      regressed += 1
    }
    let flags = Array::make(sample.gold.length(), 0)
    for j in left.missed {
      flags[j] += 1
    }
    for j in right.missed {
      flags[j] += 2
    }
    let gained = []
    let lost = []
    let both_missed = []
    for j, mask in flags {
      match mask {
        1 => gained.push(j)
        2 => lost.push(j)
        3 => both_missed.push(j)
        _ => ()
      }
    }
    documents.push({
      id: sample.id,
      change,
      gained,
      lost,
      both_missed,
      extra_a: left.extra,
      extra_b: right.extra,
    })
  }
  let aa = Map([])
  let bb = Map([])
  let keys = []
  for r in a.labels {
    aa[r.label] = r.counts
    keys.push(r.label)
  }
  for r in b.labels {
    bb[r.label] = r.counts
    if !aa.contains(r.label) {
      keys.push(r.label)
    }
  }
  keys.sort()
  let z = Tally::zero().counts()
  let labels : Array[LabelChange] = keys.map(k => {
    label: k,
    change: change_of(aa.get_or_default(k, z), bb.get_or_default(k, z)),
  })
  {
    threshold_bps,
    micro: change_of(a.micro, b.micro),
    improved,
    regressed,
    unchanged: samples.length() - improved - regressed,
    documents,
    labels,
  }
}

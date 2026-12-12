///|
fn validate_spans(
  id : String,
  side : String,
  size : Int32,
  spans : Array[Span],
) -> Unit raise SpanError {
  for i, s in spans {
    guard s.start >= 0 && s.start < s.stop && s.stop <= size else {
      raise BadRange(id, side, i, s.start, s.stop)
    }
    guard s.label.trim().length() > 0 else { raise EmptyLabel(id, side, i) }
  }
}

///|
priv struct Tally {
  mut g : Int64
  mut p : Int64
  mut matched : Int64
}

///|
fn Tally::zero() -> Tally {
  { g: 0L, p: 0L, matched: 0L, }
}

///|
fn Tally::counts(self : Tally) -> Counts {
  {
    tp: self.matched,
    fp: self.p - self.matched,
    fn_count: self.g - self.matched,
  }
}

///|
/// At threshold 10000 only exact boundaries match. At 0 the overlap must still
/// be positive. Each span is used at most once. Labels are case-sensitive.
pub fn evaluate(
  documents : Array[Document],
  threshold_bps~ : Int32 = 10000,
) -> Report raise SpanError {
  guard threshold_bps >= 0 && threshold_bps <= 10000 else {
    raise BadThreshold(threshold_bps)
  }
  let seen : Map[String, Bool] = Map([])
  for i, d in documents {
    guard d.id.trim().length() > 0 else { raise EmptyId(i) }
    guard !seen.contains(d.id) else { raise DuplicateId(d.id) }
    seen[d.id] = true
    guard d.size >= 0 else { raise BadSize(d.id, d.size) }
    validate_spans(d.id, "gold", d.size, d.gold)
    validate_spans(d.id, "predicted", d.size, d.predicted)
  }
  let table : Map[String, Tally] = Map([])
  let total = Tally::zero()
  let rows = []
  for d in documents {
    let hits = if threshold_bps == 10000 {
      exact(d)
    } else {
      solve(sweep(d, threshold_bps), d.predicted.length())
    }
    let gs = Array::make(d.gold.length(), false)
    let ps = Array::make(d.predicted.length(), false)
    for pair in hits {
      gs[pair.gold] = true
      ps[pair.predicted] = true
    }
    let missed = []
    let extra = []
    for i, s in d.gold {
      let t = table.get_or_init(s.label, Tally::zero)
      t.g += 1L
      if gs[i] {
        t.matched += 1L
      } else {
        missed.push(i)
      }
    }
    for i, s in d.predicted {
      let t = table.get_or_init(s.label, Tally::zero)
      t.p += 1L
      if !ps[i] {
        extra.push(i)
      }
    }
    total.g += d.gold.length().to_int64()
    total.p += d.predicted.length().to_int64()
    total.matched += hits.length().to_int64()
    let counts : Counts = {
      tp: hits.length().to_int64(),
      fp: extra.length().to_int64(),
      fn_count: missed.length().to_int64(),
    }
    rows.push({ id: d.id, hits, missed, extra, counts, })
  }
  let keys = table.keys().to_array()
  keys.sort()
  let labels = []
  let mut sum = 0.0
  for label in keys {
    let counts = table.at(label).counts()
    sum += counts.f1()
    labels.push({ label, counts, })
  }
  let macro_f1 = if keys.is_empty() {
    0.0
  } else {
    sum / keys.length().to_double()
  }
  { threshold_bps, documents: rows, labels, micro: total.counts(), macro_f1, }
}

///|
/// A minimal JSON boundary shared by the CLI and the browser example.
/// The payload has two fields: threshold_bps and documents. No IO is performed.
#derive(FromJson)
priv struct Request {
  threshold_bps : Int32
  documents : Array[Document]
}

///|
pub fn evaluate_json(input : String) -> String {
  try {
    let json = @json.parse(input[:], reject_duplicate_keys=true)
    let r : Request = @json.from_json(json)
    let report = evaluate(r.documents, threshold_bps=r.threshold_bps) catch {
      e => {
        let result : Json = {
          "ok": false,
          "error": "Invalid annotation request",
          "detail": @json.to_json(e),
        }
        return result.stringify()
      }
    }
    let output : Json = { "ok": true, "report": @json.to_json(report) }
    output.stringify()
  } catch {
    err => {
      let result : Json = {
        "ok": false,
        "error": @json.to_json(err.to_string()),
      }
      result.stringify()
    }
  }
}

///|
/// Context immediately surrounding the quotation. Pass empty strings when
/// only a literal is available. A repeated unqualified quote stays unresolved.
#derive(Eq, Debug, FromJson, ToJson)
pub(all) struct Citation {
  quote : String
  label : String
  prefix : String
  suffix : String
}

///|
#derive(Eq, Debug, ToJson)
pub(all) enum EvidenceStatus {
  Exact
  Partial
  MissingQuote
  AmbiguousQuote
  Duplicate
  WrongLabel
  BelowThreshold
  Competing
  Unrelated
}

///|
/// reference also identifies a nearby gold span on a rejected citation.
/// Only Exact and Partial are credited. source stores bounded alternatives.
#derive(Eq, Debug, ToJson)
pub(all) struct EvidenceRow {
  claim : Int32
  status : EvidenceStatus
  source : Occurrences
  reference : Int32?
  overlap : Int32
  union_size : Int32
}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct EvidenceReport {
  rows : Array[EvidenceRow]
  missed : Array[Int32]
  counts : Counts
  threshold_bps : Int32
}

///|
/// For an unmatched quote, find the strongest overlapping reference. A
/// same-label candidate takes priority; ratios are compared without rounding.
fn explain_rejection(
  s : Span,
  gold : Array[Span],
  duplicate : Bool,
  t : Int32,
) -> (EvidenceStatus, Int32?, Int32, Int32) {
  let mut best = -1
  let mut top = 0
  let mut width = 1
  let mut aligned = false
  for i, g in gold {
    let cross = s.stop.min(g.stop) - s.start.max(g.start)
    if cross <= 0 {
      continue
    }
    let total = s.stop.max(g.stop) - s.start.min(g.start)
    let like = s.label == g.label
    if (like && !aligned) ||
      (
        like == aligned &&
        cross.to_int64() * width.to_int64() > top.to_int64() * total.to_int64()
      ) {
      best = i
      top = cross
      width = total
      aligned = like
    }
  }
  let status : EvidenceStatus = if duplicate {
    Duplicate
  } else if best < 0 {
    Unrelated
  } else if !aligned {
    WrongLabel
  } else if top.to_int64() * 10000L < width.to_int64() * t.to_int64() {
    BelowThreshold
  } else {
    Competing
  }
  if best < 0 {
    (status, None, 0, 0)
  } else {
    (status, Some(best), top, width)
  }
}

///|
/// Audit quoted evidence against gold spans in scalar coordinates. Every
/// unresolved claim counts as a false positive; none silently disappear.
pub fn check_evidence(
  text : String,
  gold : Array[Span],
  claims : Array[Citation],
  threshold_bps~ : Int32 = 10000,
) -> EvidenceReport raise SpanError {
  guard threshold_bps >= 0 && threshold_bps <= 10000 else {
    raise BadThreshold(threshold_bps)
  }
  let size = text.char_length()
  validate_spans("text", "gold", size, gold)
  for k, c in claims {
    guard c.label.trim().length() > 0 else {
      raise EmptyLabel("text", "claim", k)
    }
  }
  // KMP avoids building a trie for a single query. For a batch we scan the
  // source once and share failure links even if contexts or labels differ.
  let matches = if claims.length() == 1 {
    let c = claims[0]
    [locate(text, c.quote, prefix=c.prefix, suffix=c.suffix, limit=8)]
  } else {
    QuoteSet::new(claims).find(text, limit=8)
  }
  let linked : Array[Int32] = []
  let resolved : Array[Span] = []
  for k, c in claims {
    let o = matches[k]
    if o.count == 1 {
      let r = o.ranges[0]
      linked.push(resolved.length())
      resolved.push({ start: r.start, stop: r.stop, label: c.label, })
    } else {
      linked.push(-1)
    }
  }
  let doc : Document = { id: "text", size, gold, predicted: resolved, }
  let evaluated = evaluate([doc], threshold_bps~).documents[0]
  let selected : Map[Int32, Hit] = Map([])
  let credited : Map[(Int32, Int32, String), Bool] = Map([])
  for h in evaluated.hits {
    selected[h.predicted] = h
    let s = resolved[h.predicted]
    credited[(s.start, s.stop, s.label)] = true
  }
  let seen : Map[(Int32, Int32, String), Bool] = Map([])
  let rows = []
  for claim, source in matches {
    let i = linked[claim]
    let (status, reference, overlap, union_size) = if i < 0 {
      let issue : EvidenceStatus = if source.count == 0 {
        MissingQuote
      } else {
        AmbiguousQuote
      }
      (issue, None, 0, 0)
    } else {
      let s = resolved[i]
      let key = (s.start, s.stop, s.label)
      let repeated = credited.contains(key) || seen.contains(key)
      seen[key] = true
      match selected.get(i) {
        Some(h) => {
          let result : EvidenceStatus = if h.overlap == h.union_size {
            Exact
          } else {
            Partial
          }
          (result, Some(h.gold), h.overlap, h.union_size)
        }
        None => explain_rejection(s, gold, repeated, threshold_bps)
      }
    }
    rows.push({ claim, status, source, reference, overlap, union_size, })
  }
  let counts : Counts = {
    tp: evaluated.counts.tp,
    fp: claims.length().to_int64() - evaluated.counts.tp,
    fn_count: evaluated.counts.fn_count,
  }
  { rows, missed: evaluated.missed, counts, threshold_bps, }
}

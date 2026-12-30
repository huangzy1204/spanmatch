///|
/// The CLI and browser use exactly the same decoders and scoring paths.
#derive(FromJson)
priv struct Request {
  threshold_bps : Int32
  documents : Array[Document]
}

///|
#derive(FromJson)
priv struct QuoteRequest {
  threshold_bps : Int32
  text : String
  gold : Array[Span]
  claims : Array[Citation]
}

///|
#derive(FromJson)
priv struct MaskRequest {
  size : Int32
  expected : Array[Interval]
  actual : Array[Interval]
}

///|
#derive(FromJson)
priv struct PairRequest {
  threshold_bps : Int32
  samples : Array[PairInput]
}

///|
#derive(FromJson)
priv struct TagRequest {
  scheme : TagScheme
  threshold_bps : Int32
  documents : Array[TaggedDocument]
}

///|
#derive(FromJson)
priv struct ColumnRequest {
  scheme : TagScheme
  threshold_bps : Int32
  input : String
}

///|
#derive(FromJson)
priv struct DoccanoRequest {
  threshold_bps : Int32
  unit : UnitOfText
  gold : String
  predicted : String
}

///|
#derive(FromJson)
priv struct StudioRequest {
  threshold_bps : Int32
  unit : UnitOfText
  input : String
}

///|
fn result_of(value : Json) -> Json {
  { "ok": true, "report": value }
}

///|
/// Return normalized coordinates, never the source files or text fragments.
fn annotation_result(
  docs : Array[Document],
  threshold : Int32,
) -> Json raise SpanError {
  let report = evaluate(docs, threshold_bps=threshold)
  { "ok": true, "report": @json.to_json(report), "spans": @json.to_json(docs) }
}

///|
fn dispatch(json : Json) -> Json raise {
  match json {
    { "mode": "comparison_curve", "samples": samples, .. } =>
      result_of(@json.to_json(comparison_curve(@json.from_json(samples))))
    { "mode": "curve", "documents": docs, .. } =>
      result_of(@json.to_json(threshold_curve(@json.from_json(docs))))
    { "mode": "parse_samples", "input": String(input), .. } =>
      result_of(@json.to_json(parse_samples(input)))
    { "mode": "doccano", .. } => {
      let r : DoccanoRequest = @json.from_json(json)
      let docs = parse_doccano(
        r.gold,
        r.predicted,
        gold_unit=r.unit,
        predicted_unit=r.unit,
      )
      annotation_result(docs, r.threshold_bps)
    }
    { "mode": "label_studio", .. } => {
      let r : StudioRequest = @json.from_json(json)
      annotation_result(
        parse_label_studio(r.input, unit=r.unit),
        r.threshold_bps,
      )
    }
    { "mode": "conll", .. } => {
      let r : ColumnRequest = @json.from_json(json)
      annotation_result(parse_conll(r.input, scheme=r.scheme), r.threshold_bps)
    }
    { "mode": "tags", .. } => {
      let r : TagRequest = @json.from_json(json)
      let docs = r.documents.map(d => d.to_document(scheme=r.scheme))
      result_of(@json.to_json(evaluate(docs, threshold_bps=r.threshold_bps)))
    }
    { "mode": "evidence", .. } => {
      let r : QuoteRequest = @json.from_json(json)
      result_of(
        @json.to_json(
          check_evidence(
            r.text,
            r.gold,
            r.claims,
            threshold_bps=r.threshold_bps,
          ),
        ),
      )
    }
    { "mode": "redaction", .. } => {
      let r : MaskRequest = @json.from_json(json)
      result_of(@json.to_json(audit_redaction(r.size, r.expected, r.actual)))
    }
    { "mode": "compare", .. } => {
      let r : PairRequest = @json.from_json(json)
      let c = compare_models(r.samples, threshold_bps=r.threshold_bps)
      match json {
        { "bootstrap": true, .. } => {
          let interval = paired_bootstrap(c)
          {
            "ok": true,
            "report": @json.to_json(c),
            "interval": @json.to_json(interval),
          }
        }
        { "bootstrap": false, .. } => result_of(@json.to_json(c))
        { "bootstrap": _, .. } =>
          { "ok": false, "error": "bootstrap must be a boolean" }
        _ => result_of(@json.to_json(c))
      }
    }
    _ => {
      if json is { "mode": _, .. } && !(json is { "mode": "spans", .. }) {
        return { "ok": false, "error": "Unknown mode" }
      }
      let r : Request = @json.from_json(json)
      result_of(
        @json.to_json(evaluate(r.documents, threshold_bps=r.threshold_bps)),
      )
    }
  }
}

///|
/// A single request with explicit success flag. Shape and syntax errors do
/// not echo user input. Structured range errors may include document IDs.
pub fn evaluate_json(input : String) -> String {
  review_json(input).stringify()
}

///|
/// Typed JSON response for native programs that need the status or counters.
/// Handles user-input errors with the same envelope as evaluate_json.
pub fn review_json(input : String) -> Json {
  try {
    let json = strict_json(input[:], 0)
    dispatch(json)
  } catch {
    err => {
      let result : Json = match err {
        AnnotationError::_ as e =>
          {
            "ok": false,
            "error": "Invalid annotation export",
            "detail": @json.to_json(e),
          }
        InputError::_ as e =>
          {
            "ok": false,
            "error": "Invalid JSON or field type",
            "detail": @json.to_json(e),
          }
        SpanError::_ as e =>
          {
            "ok": false,
            "error": "Invalid annotation request",
            "detail": @json.to_json(e),
          }
        ColumnError::_ as e =>
          {
            "ok": false,
            "error": "Invalid CoNLL input",
            "detail": @json.to_json(e),
          }
        TagError::_ as e =>
          {
            "ok": false,
            "error": "Invalid tag sequence",
            "detail": @json.to_json(e),
          }
        ResampleError::_ as e =>
          {
            "ok": false,
            "error": "Invalid resampling request",
            "detail": @json.to_json(e),
          }
        _ => { "ok": false, "error": "Invalid JSON or field type" }
      }
      result
    }
  }
}

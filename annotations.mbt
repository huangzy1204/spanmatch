///|
/// One-based record and region numbers. Keep source text and original
/// identifiers out of errors (documents may contain private material).
#derive(Eq, Debug, ToJson)
pub(all) suberror AnnotationError {
  BadDocument(String, Int32)
  DuplicateDocument(String, Int32)
  MissingDocument(String, Int32)
  MixedIdentifiers(String, Int32)
  TextMismatch(Int32, Int32)
  SelectOne(String, Int32)
  BadRegion(String, Int32, Int32)
  BadBoundary(String, Int32, Int32)
  FragmentMismatch(String, Int32, Int32)
}

///|
priv struct AnnotationRecord {
  number : Int32
  id : String?
  text : String
  spans : Array[Span]
}

///|
/// String and integer IDs are normalized to strings without lossy coercion.
fn record_id(
  row : Json,
  side : String,
  n : Int32,
) -> String? raise AnnotationError {
  match row {
    { "id": String(id), .. } if !id.trim().is_empty() => Some(id)
    { "id": Number(v, ..), .. } if v >= -9007199254740991.0 &&
      v <= 9007199254740991.0 &&
      v.to_int64().to_double() == v => Some(v.to_int64().to_string())
    { "id": _, .. } => raise BadDocument(side, n)
    _ => None
  }
}

///|
fn append_region(
  spans : Array[Span],
  idx : TextIndex,
  unit : UnitOfText,
  raw : Span,
  side : String,
  n : Int32,
  j : Int32,
) -> Unit raise AnnotationError {
  guard !raw.label.trim().is_empty() else { raise BadRegion(side, n, j) }
  guard raw.start >= 0 && raw.start < raw.stop else {
    raise BadBoundary(side, n, j)
  }
  let span = idx.translate(raw, source=unit, target=Scalar) catch {
    _ => raise BadBoundary(side, n, j)
  }
  spans.push(span)
}

///|
#derive(FromJson)
priv struct ExportEntity {
  start_offset : Int32
  end_offset : Int32
  label : String
}

///|
fn doccano_record(
  row : Json,
  number : Int32,
  side : String,
  unit : UnitOfText,
) -> AnnotationRecord raise {
  guard row is { "text": String(text), .. } else {
    raise BadDocument(side, number)
  }
  let id = record_id(row, side, number)
  let idx = TextIndex::new(text)
  let spans = []
  let mut found = false
  guard row is Object(obj) else { raise BadDocument(side, number) }
  for key in ["label", "labels", "entities"] {
    guard obj.get(key) is Some(value) else { continue }
    guard !found && value is Array(values) else {
      raise BadDocument(side, number)
    }
    found = true
    for i, entry in values {
      let s : Span = if key == "entities" {
        let e : ExportEntity = @json.from_json(entry) catch {
          _ => raise BadRegion(side, number, i + 1)
        }
        { start: e.start_offset, stop: e.end_offset, label: e.label, }
      } else {
        let triple : (Int32, Int32, String) = @json.from_json(entry) catch {
          _ => raise BadRegion(side, number, i + 1)
        }
        { start: triple.0, stop: triple.1, label: triple.2, }
      }
      append_region(spans, idx, unit, s, side, number, i + 1)
    }
  }
  guard found else { raise BadDocument(side, number) }
  { number, id, text, spans, }
}

///|
fn index_doccano(
  input : String,
  side : String,
  unit : UnitOfText,
  use_ids : Bool?,
) -> (Bool, Map[String, AnnotationRecord]) raise {
  let items = records(input, "documents")
  let by_key : Map[String, AnnotationRecord] = Map([])
  let mut has_ids = use_ids
  for item in items {
    let (n, row) = item
    let rec = doccano_record(row, n, side, unit)
    let present = rec.id is Some(_)
    if has_ids is Some(previous) && previous != present {
      raise MixedIdentifiers(side, n)
    }
    has_ids = Some(present)
    let key = rec.id.unwrap_or(rec.text)
    guard !by_key.contains(key) else { raise DuplicateDocument(side, n) }
    by_key[key] = rec
  }
  (has_ids.unwrap_or(false), by_key)
}

///|
/// Align two Doccano text-label exports by ID or, if every ID is absent,
/// unique original text. Never zip by row number. Emit only scalar spans.
pub fn parse_doccano(
  gold : String,
  predicted : String,
  gold_unit~ : UnitOfText = Scalar,
  predicted_unit~ : UnitOfText = Scalar,
) -> Array[Document] raise {
  let (by_id, left) = index_doccano(gold, "gold", gold_unit, None)
  let (_, right) = index_doccano(
    predicted,
    "predicted",
    predicted_unit,
    Some(by_id),
  )
  let docs : Array[Document] = []
  for key, g in left {
    guard right.get(key) is Some(p) else {
      raise MissingDocument("predicted", g.number)
    }
    guard g.text == p.text else { raise TextMismatch(g.number, p.number) }
    docs.push({
      id: g.id.unwrap_or("row-\{g.number}"),
      size: g.text.char_length(),
      gold: g.spans,
      predicted: p.spans,
    })
  }
  for key, p in right {
    guard left.contains(key) else { raise MissingDocument("gold", p.number) }
  }
  docs
}

///|
#derive(FromJson)
priv struct StudioValue {
  start : Int32
  end : Int32
  labels : Array[String]
}

///|
fn studio_side(
  row : Json,
  text : String,
  idx : TextIndex,
  unit : UnitOfText,
  side : String,
  n : Int32,
) -> Array[Span] raise {
  guard row is Object(obj) && obj.get(side) is Some(Array(choices)) else {
    raise BadDocument(side, n)
  }
  let live = choices.filter(c => !(c is { "was_cancelled": true, .. }))
  guard live is [{ "result": Array(regions), .. }] else {
    raise SelectOne(side, n)
  }
  let spans = []
  for i, r in regions {
    let j = i + 1
    guard r is { "type": "labels", "value": value, .. } else {
      raise BadRegion(side, n, j)
    }
    let data : StudioValue = @json.from_json(value) catch {
      _ => raise BadRegion(side, n, j)
    }
    guard !data.labels.is_empty() else { raise BadRegion(side, n, j) }
    let seen : Map[String, Bool] = Map([])
    for label in data.labels {
      guard !seen.contains(label) else { raise BadRegion(side, n, j) }
      seen[label] = true
      let raw : Span = { start: data.start, stop: data.end, label, }
      append_region(spans, idx, unit, raw, side, n, j)
    }
    // Label Studio may include a snippet. Validate it against the original
    // before discarding it. This also catches many wrong-unit exports.
    if value is { "text": snippet, .. } {
      let start = idx.convert(data.start, source=unit, target=Utf16)
      let stop = idx.convert(data.end, source=unit, target=Utf16)
      guard snippet is String(s) && text[start:stop] == s else {
        raise FragmentMismatch(side, n, j)
      }
    }
  }
  spans
}

///|
/// Plain-text Label Studio tasks. Require one non-cancelled annotation and
/// one prediction per task, with label regions only. Never pick a reviewer
/// or prediction version arbitrarily. Select the source offset unit explicitly.
pub fn parse_label_studio(
  input : String,
  unit~ : UnitOfText = Scalar,
) -> Array[Document] raise {
  let docs : Array[Document] = []
  let used : Map[String, Bool] = Map([])
  for item in records(input, "tasks") {
    let (n, task) = item
    guard task is { "data": { "text": String(text), .. }, .. } else {
      raise BadDocument("tasks", n)
    }
    let idx = TextIndex::new(text)
    let id = record_id(task, "tasks", n).unwrap_or("row-\{n}")
    guard !used.contains(id) else { raise DuplicateDocument("tasks", n) }
    used[id] = true
    let gold = studio_side(task, text, idx, unit, "annotations", n)
    let predicted = studio_side(task, text, idx, unit, "predictions", n)
    docs.push({ id, size: idx.size(Scalar), gold, predicted, })
  }
  docs
}

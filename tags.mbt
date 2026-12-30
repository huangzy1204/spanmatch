///|
/// Strict flat sequence formats. BIO uses the IOB2 convention: every entity
/// begins with B, even when the previous label was different.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) enum TagScheme {
  BIO
  BIOES
  BILOU
}

///|
/// A document of aligned tag sequences. No token content is required.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct TaggedDocument {
  id : String
  gold : Array[String]
  predicted : Array[String]
}

///|
/// Decoding errors identify the document, side and offending token. Encoding
/// and projection errors use the original span or token index. Raw tag values
/// and text never enter these errors.
#derive(Eq, Debug, ToJson)
pub(all) suberror TagError {
  InvalidTag(String, String, Int32)
  UnexpectedInside(String, String, Int32)
  IncompleteEntity(String, String, Int32)
  TokenCountMismatch(String, Int32, Int32)
  InvalidTokenOffset(Int32)
  InvalidTokenSpan(Int32)
  NestedOrOverlapping(Int32)
}

///|
#derive(Eq)
priv enum Mark {
  Outside
  Begin
  Inside
  End
  Single
}

///|
fn parse_mark(tag : String, scheme : TagScheme) -> (Mark, String)? {
  if tag == "O" {
    return Some((Outside, ""))
  }
  guard tag.split_once("-") is Some((prefix, label)) else { return None }
  if label.is_empty() || label.trim() != label {
    return None
  }
  let kind : Mark = match prefix {
    "B" => Begin
    "I" => Inside
    "S" if scheme == BIOES => Single
    "E" if scheme == BIOES => End
    "U" if scheme == BILOU => Single
    "L" if scheme == BILOU => End
    _ => return None
  }
  Some((kind, label.to_owned()))
}

///|
/// Convert strict BIO/BIOES/BILOU tags to half-open token spans. Invalid
/// transitions are rejected; this never repairs an orphan I tag.
pub fn decode_tags(
  tags : Array[String],
  scheme~ : TagScheme = BIO,
  id~ : String = "",
  side~ : String = "tags",
) -> Array[Span] raise TagError {
  let spans = []
  let mut start = -1
  let mut label = ""
  for i, tag in tags {
    guard parse_mark(tag, scheme) is Some((mark, value)) else {
      raise InvalidTag(id, side, i)
    }
    if mark == Inside || mark == End {
      guard start >= 0 && label == value else {
        raise UnexpectedInside(id, side, i)
      }
      if mark == End {
        spans.push(Span::{ start, stop: i + 1, label, })
        start = -1
      }
      continue
    }
    if start >= 0 {
      guard scheme == BIO else { raise IncompleteEntity(id, side, start) }
      spans.push({ start, stop: i, label, })
      start = -1
    }
    if mark == Begin {
      label = value
      start = i
    } else if mark == Single {
      spans.push({ start: i, stop: i + 1, label: value, })
    }
  }
  if start >= 0 {
    guard scheme == BIO else { raise IncompleteEntity(id, side, start) }
    spans.push({ start, stop: tags.length(), label, })
  }
  spans
}

///|
/// Encode unordered, non-overlapping token spans. This rejects lossy input
/// such as nested entities, duplicate spans and padded or empty labels.
pub fn encode_tags(
  size : Int32,
  spans : Array[Span],
  scheme~ : TagScheme = BIO,
) -> Array[String] raise TagError {
  if size < 0 {
    raise InvalidTokenSpan(-1)
  }
  let order = Array::makei(spans.length(), i => i)
  order.sort_by_key(i => (spans[i].start, spans[i].stop, i))
  let mut last = 0
  for i in order {
    let x = spans[i]
    guard x.start >= 0 &&
      x.stop > x.start &&
      x.stop <= size &&
      !x.label.is_empty() &&
      x.label.trim() == x.label[:] else {
      raise InvalidTokenSpan(i)
    }
    guard x.start >= last else { raise NestedOrOverlapping(i) }
    last = x.stop
  }
  let output = Array::make(size, "O")
  for x in spans {
    let label = x.label
    if x.stop == x.start + 1 && scheme != BIO {
      output[x.start] = (if scheme == BILOU { "U-" } else { "S-" }) + label
      continue
    }
    output[x.start] = "B-" + label
    let inside = "I-" + label
    for j in (x.start + 1)..<x.stop {
      output[j] = inside
    }
    if scheme != BIO {
      output[x.stop - 1] = (if scheme == BILOU { "L-" } else { "E-" }) + label
    }
  }
  output
}

///|
/// Project token spans to the coordinates supplied by a tokenizer. Adjacent
/// tokens may have whitespace gaps. Spans include interior whitespace. This
/// checks all offsets, including unused tokens. Empty special tokens must
/// be removed together with their tags before projection.
pub fn project_tokens(
  offsets : Array[Interval],
  spans : Array[Span],
) -> Array[Span] raise TagError {
  let mut last = 0
  for i, t in offsets {
    guard t.start >= last && t.stop > t.start else {
      raise InvalidTokenOffset(i)
    }
    last = t.stop
  }
  let out = []
  for i, x in spans {
    guard x.start >= 0 &&
      x.start < x.stop &&
      x.stop <= offsets.length() &&
      !x.label.trim().is_empty() else {
      raise InvalidTokenSpan(i)
    }
    out.push(Span::{
      start: offsets[x.start].start,
      stop: offsets[x.stop - 1].stop,
      label: x.label,
    })
  }
  out
}

///|
/// Convert both sides to token spans after checking sequence alignment.
/// Combine the result with evaluate() to get full entity-level metrics.
pub fn TaggedDocument::to_document(
  self : TaggedDocument,
  scheme~ : TagScheme = BIO,
) -> Document raise TagError {
  let size = self.gold.length()
  guard size == self.predicted.length() else {
    raise TokenCountMismatch(self.id, size, self.predicted.length())
  }
  {
    id: self.id,
    size,
    gold: decode_tags(self.gold, scheme~, id=self.id, side="gold"),
    predicted: decode_tags(
      self.predicted,
      scheme~,
      id=self.id,
      side="predicted",
    ),
  }
}

///|
/// Scalar counts are not grapheme counts. No normalization is performed.
#derive(Eq, ToJson, Debug)
pub(all) enum UnitOfText {
  Scalar
  Utf8
  Utf16
}

///|
/// Two monotone offset tables. Each contains the final end-of-text boundary.
pub struct TextIndex {
  priv bytes : Array[Int32]
  priv words : Array[Int32]
}

///|
/// Builds the index in O(n), rejecting unpaired UTF-16 surrogates.
pub fn TextIndex::new(text : String) -> TextIndex raise SpanError {
  let bytes = [0]
  let words = [0]
  let mut b = 0
  let mut w = 0
  while w < text.length() {
    guard text.get_char(w) is Some(c) else { raise MalformedText(w) }
    let code = c.to_int()
    let len = if code < 128 {
      1
    } else if code < 2048 {
      2
    } else if code < 65536 {
      3
    } else {
      4
    }
    guard b <= 2147483647 - len else { raise TextTooLong }
    b += len
    w += if code < 65536 { 1 } else { 2 }
    bytes.push(b)
    words.push(w)
  }
  { bytes, words, }
}

///|
pub fn TextIndex::size(self : TextIndex, unit : UnitOfText) -> Int32 {
  match unit {
    Scalar => self.bytes.length() - 1
    Utf8 => self.bytes[self.bytes.length() - 1]
    Utf16 => self.words[self.words.length() - 1]
  }
}

///|
/// Rejects offsets in the middle of a code point, even for identity conversions.
pub fn TextIndex::convert(
  self : TextIndex,
  offset : Int32,
  source~ : UnitOfText,
  target~ : UnitOfText,
) -> Int32 raise SpanError {
  let i = match source {
    Scalar => {
      guard offset >= 0 && offset < self.bytes.length() else {
        raise InvalidOffset(source, offset)
      }
      offset
    }
    Utf8 | Utf16 => {
      let offsets = if source == Utf8 { self.bytes } else { self.words }
      guard offsets.binary_search(offset) is Ok(k) else {
        raise InvalidOffset(source, offset)
      }
      k
    }
  }
  match target {
    Scalar => i
    Utf8 => self.bytes[i]
    Utf16 => self.words[i]
  }
}

///|
/// Converts both endpoints. evaluate() separately checks order and labels.
pub fn TextIndex::translate(
  self : TextIndex,
  span : Span,
  source~ : UnitOfText,
  target~ : UnitOfText,
) -> Span raise SpanError {
  {
    start: self.convert(span.start, source~, target~),
    stop: self.convert(span.stop, source~, target~),
    label: span.label,
  }
}

///|
/// Normalize independent annotations to Unicode scalar coordinates before IoU.
pub fn text_document(
  id : String,
  text : String,
  gold~ : Array[Span],
  predicted~ : Array[Span],
  gold_unit~ : UnitOfText = Scalar,
  predicted_unit~ : UnitOfText = Scalar,
) -> Document raise SpanError {
  let idx = TextIndex::new(text)
  {
    id,
    size: idx.size(Scalar),
    gold: gold.map(s => idx.translate(s, source=gold_unit, target=Scalar)),
    predicted: predicted.map(s => {
      idx.translate(s, source=predicted_unit, target=Scalar)
    }),
  }
}

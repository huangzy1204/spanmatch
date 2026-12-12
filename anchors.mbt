///|
/// Start and stop always count Unicode scalar values, never UTF-16 halves.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Interval {
  start : Int32
  stop : Int32
}

///|
/// count is exact even when ranges has been truncated to the caller's limit.
#derive(Eq, Debug, ToJson)
pub(all) struct Occurrences {
  count : Int32
  ranges : Array[Interval]
}

///|
/// Collect matches including overlaps with a linear KMP pass. The caller
/// supplies a single pattern that can include exact text on either side.
/// No text from the source document is copied into the result.
fn find_ranges(
  text : String,
  literal : String,
  offset : Int32,
  width : Int32,
  limit : Int32,
) -> Occurrences {
  let target = literal.to_array()
  let fail = Array::make(target.length(), 0)
  let mut k = 0
  for i in 1..<target.length() {
    while k > 0 && target[i] != target[k] {
      k = fail[k - 1]
    }
    if target[i] == target[k] {
      k += 1
    }
    fail[i] = k
  }
  let mut count = 0
  let ranges = []
  let mut pos = 0
  k = 0
  for c in text {
    while k > 0 && c != target[k] {
      k = fail[k - 1]
    }
    if c == target[k] {
      k += 1
    }
    pos += 1
    if k == target.length() {
      count += 1
      if ranges.length() < limit {
        let start = pos - k + offset
        ranges.push({ start, stop: start + width, })
      }
      k = fail[k - 1]
    }
  }
  { count, ranges, }
}

///|
/// Literal quote anchoring. prefix and suffix are immediate context and do
/// not belong to the returned span. Empty quotes yield no candidates.
pub fn locate(
  text : String,
  quote : String,
  prefix~ : String = "",
  suffix~ : String = "",
  limit~ : Int32 = 16,
) -> Occurrences {
  if quote.is_empty() {
    return { count: 0, ranges: [], }
  }
  find_ranges(
    text,
    prefix + quote + suffix,
    prefix.char_length(),
    quote.char_length(),
    limit.max(0),
  )
}

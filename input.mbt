///|
/// Physical line numbers and JSON column numbers are one-based. Invalid
/// records in an array use their one-based position. Never include raw input.
#derive(Eq, Debug, ToJson)
pub(all) suberror InputError {
  DuplicateField(Int32, Int32)
  InvalidJson(Int32, Int32)
  InvalidRecord(Int32)
  EmptyInput
}

///|
/// Keep a single strict decoder for CLI requests and text pasted into the UI.
/// Decoding first with JavaScript would lose nested or escaped duplicates.
fn strict_json(input : StringView, offset : Int32) -> Json raise InputError {
  @json.parse(input, reject_duplicate_keys=true) catch {
    // ParseError constructors are becoming opaque in core. Inspect the
    // public ToJson position only and discard the offending key or text.
    err =>
      match @json.to_json(err) {
        [
          String(kind),
          { "line": Number(l, ..), "column": Number(c, ..), .. },
          ..,
        ] => {
          let line = l.to_int() + offset
          let column = c.to_int() + 1
          if kind == "DuplicateKey" {
            raise DuplicateField(line, column)
          }
          raise InvalidJson(line, column)
        }
        _ => raise InvalidJson(offset + 1, 1)
      }
  }
}

///|
/// Try a complete JSON document before recognizing JSON Lines. A multiline
/// object containing a duplicate must never be reinterpreted as JSONL.
fn records(
  input : String,
  field : String,
) -> Array[(Int32, Json)] raise InputError {
  let text = input.strip_prefix("\u{feff}").unwrap_or(input[:])
  guard !text.trim().is_empty() else { raise EmptyInput }
  let root = strict_json(text, 0) catch {
    DuplicateField(_, _) as e => raise e
    original => {
      let rows = []
      let mut line = 0
      for raw in text.split("\n") {
        line += 1
        if raw.trim().is_empty() {
          continue
        }
        let value = strict_json(raw, line - 1) catch {
          e => if rows.is_empty() { raise original } else { raise e }
        }
        guard value is Object(_) else { raise InvalidRecord(line) }
        rows.push((line, value))
      }
      return rows
    }
  }
  let list = match root {
    Object(obj) if obj.contains(field) => {
      guard obj.at(field) is Array(values) else { raise InvalidRecord(1) }
      values
    }
    Array(values) => values
    Object(_) => [root]
    _ => raise InvalidRecord(1)
  }
  guard !list.is_empty() else { raise EmptyInput }
  Array::makei(list.length(), i => (i + 1, list[i]))
}

///|
/// Read one pair, an array, a request containing samples or one pair per line.
/// The returned records include only the typed fields, without auxiliary text.
/// Full interval and ID validation happens during compare_models.
pub fn parse_samples(input : String) -> Array[PairInput] raise InputError {
  records(input, "samples").map(row => {
    let (number, value) = row
    @json.from_json(value) catch {
      _ => raise InvalidRecord(number)
    }
  })
}

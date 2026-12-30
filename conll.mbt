///|
/// Line numbers are one-based in the input file. The optional text columns
/// are discarded; neither the tokens nor invalid tags enter the diagnostics.
#derive(Eq, Debug, ToJson)
pub(all) suberror ColumnError {
  MissingColumn(Int32)
  BadGoldTag(Int32)
  BadPredictedTag(Int32)
  NoSentences
}

///|
fn column_line(e : TagError, first_line : Int32) -> ColumnError {
  match e {
    InvalidTag(_, side, index)
    | UnexpectedInside(_, side, index)
    | IncompleteEntity(_, side, index) =>
      if side == "gold" {
        BadGoldTag(first_line + index)
      } else {
        BadPredictedTag(first_line + index)
      }
    _ => MissingColumn(first_line)
  }
}

///|
/// Read CoNLL-style sentences, one token per line. The final two columns are
/// gold and predicted tags. Spaces and tabs are separators. Empty lines or
/// -DOCSTART- markers separate sentences. IDs are derived from the physical
/// first line so diagnostics and results can be cross-referenced.
pub fn parse_conll(
  input : String,
  scheme~ : TagScheme = BIO,
) -> Array[Document] raise ColumnError {
  let documents = []
  let gold = []
  let predicted = []
  let mut first_line = 0
  let mut line = 0
  fn finish() -> Unit raise ColumnError {
    if gold.is_empty() {
      return
    }
    let tags : TaggedDocument = { id: "line-\{first_line}", gold, predicted, }
    let doc = tags.to_document(scheme~) catch {
      e => raise column_line(e, first_line)
    }
    documents.push(doc)
    gold.clear()
    predicted.clear()
  }
  for raw in input.split("\n") {
    line += 1
    let row = if line == 1 {
      raw.strip_prefix("\u{feff}").unwrap_or(raw).trim()
    } else {
      raw.trim()
    }
    if row.is_empty() {
      finish()
      continue
    }
    let cols = row
      .to_owned()
      .replace_all(old="\t", new=" ")
      .split(" ")
      .filter(x => !x.is_empty())
      .to_array()
    if cols[0] == "-DOCSTART-" {
      finish()
      continue
    }
    guard cols.length() >= 2 else { raise MissingColumn(line) }
    if gold.is_empty() {
      first_line = line
    }
    gold.push(cols[cols.length() - 2].to_owned())
    predicted.push(cols[cols.length() - 1].to_owned())
  }
  finish()
  guard !documents.is_empty() else { raise NoSentences }
  documents
}

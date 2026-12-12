///|
/// A half-open interval. Both endpoints count units from zero, not from one.
#derive(Eq, ToJson, FromJson, Debug)
pub(all) struct Span {
  start : Int32
  stop : Int32
  label : String
}

///|
/// One independent coordinate system. Offsets must already use the same unit.
#derive(Eq, ToJson, FromJson, Debug)
pub(all) struct Document {
  id : String
  size : Int32
  gold : Array[Span]
  predicted : Array[Span]
}

///|
/// Validation failures never yield a partial score.
#derive(Eq, ToJson, Debug)
pub(all) suberror SpanError {
  BadThreshold(Int32)
  EmptyId(Int32)
  DuplicateId(String)
  BadSize(String, Int32)
  BadRange(String, String, Int32, Int32, Int32)
  EmptyLabel(String, String, Int32)
  InvalidOffset(UnitOfText, Int32)
  MalformedText(Int32)
  TextTooLong
}

///|
/// Original input indices, with raw and fixed-point overlap.
#derive(Eq, ToJson, Debug)
pub(all) struct Hit {
  gold : Int32
  predicted : Int32
  overlap : Int32
  union_size : Int32
  iou_ppm : Int32
}

///|
/// Counts for matched pairs, unmatched predictions and missed references.
#derive(Eq, Debug)
pub(all) struct Counts {
  tp : Int64
  fp : Int64
  fn_count : Int64
}

///|
/// A zero denominator yields zero, including on all-empty documents.
pub fn Counts::precision(self : Counts) -> Double {
  if self.tp == 0L {
    0.0
  } else {
    self.tp.to_double() / (self.tp + self.fp).to_double()
  }
}

///|
pub fn Counts::recall(self : Counts) -> Double {
  if self.tp == 0L {
    0.0
  } else {
    self.tp.to_double() / (self.tp + self.fn_count).to_double()
  }
}

///|
pub fn Counts::f1(self : Counts) -> Double {
  if self.tp == 0L {
    0.0
  } else {
    let hits = 2.0 * self.tp.to_double()
    hits / (hits + self.fp.to_double() + self.fn_count.to_double())
  }
}

///|
pub impl ToJson for Counts with fn to_json(self) {
  {
    "tp": @json.to_json(self.tp.to_double()),
    "fp": @json.to_json(self.fp.to_double()),
    "fn": @json.to_json(self.fn_count.to_double()),
    "precision": @json.to_json(self.precision()),
    "recall": @json.to_json(self.recall()),
    "f1": @json.to_json(self.f1()),
  }
}

///|
#derive(Eq, ToJson, Debug)
pub(all) struct LabelScore {
  label : String
  counts : Counts
}

///|
#derive(Eq, ToJson, Debug)
pub(all) struct DocScore {
  id : String
  hits : Array[Hit]
  missed : Array[Int32]
  extra : Array[Int32]
  counts : Counts
}

///|
/// Micro counts pool all documents. Macro F1 weights each observed label once.
#derive(Eq, ToJson, Debug)
pub(all) struct Report {
  threshold_bps : Int32
  documents : Array[DocScore]
  labels : Array[LabelScore]
  micro : Counts
  macro_f1 : Double
}

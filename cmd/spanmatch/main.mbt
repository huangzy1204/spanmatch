///|
/// Native stdin and file frontend. The library remains independent of I/O.
const USAGE : String =
  #|Spanmatch · evaluate labeled spans locally
  #|Usage: spanmatch [--jsonl [--fail-fast] | --conll BIO|BIOES|BILOU] [FILE|-]
  #|                 [--threshold-bps 0..10000] [--pretty]
  #|       spanmatch (--doccano GOLD | --label-studio) [--unit scalar|utf8|utf16]
  #|                 [--threshold-bps 0..10000] [--pretty] [FILE|-]
  #|  Default: one UTF-8 JSON request on stdin or in FILE.
  #|  --jsonl       independent requests; output includes physical line numbers
  #|  --conll       last two columns are reference and prediction; blank lines split sentences
  #|  --doccano GOLD   reference export in GOLD and predictions in FILE or stdin
  #|  --label-studio   text tasks with one annotation and prediction per record
  #|  --unit        input offsets for export files (default: scalar)
  #|  --threshold-bps   CoNLL or annotation exports; 10000 exact (default), 0 any positive overlap
  #|  --pretty      single JSON and CoNLL only
  #|Exit: 0 success, 1 rejected input, 2 usage, empty stream or I/O error.
  #|Run --example to print a sample JSON request.

///|
const EXAMPLE : String =
  #|{"mode":"tags","scheme":"BIO","threshold_bps":10000,"documents":[{"id":"demo","gold":["B-LOC","I-LOC"],"predicted":["B-LOC","O"]}]}

///|
#derive(Eq)
priv enum SourceFormat {
  Single
  Lines
  Columns(@lib.TagScheme)
  Doccano(String)
  Studio
}

///|
priv struct Options {
  format : SourceFormat
  path : String
  pretty : Bool
  fail_fast : Bool
  threshold : Int32
  unit : @lib.UnitOfText
}

///|
fn parse_args(args : Array[String]) -> Options? {
  let mut path = None
  let mut format : SourceFormat = Single
  let mut pretty = false
  let mut fail_fast = false
  let mut threshold = None
  let mut unit : @lib.UnitOfText? = None
  let mut k = 0
  while k < args.length() {
    let arg = args[k]
    k += 1
    match arg {
      "--pretty" if !pretty => pretty = true
      "--fail-fast" if !fail_fast => fail_fast = true
      "--jsonl" if format == Single => format = Lines
      "--label-studio" if format == Single => format = Studio
      "--doccano" if format == Single && k < args.length() => {
        guard !args[k].has_prefix("-") && !args[k].is_empty() else {
          return None
        }
        format = Doccano(args[k])
        k += 1
      }
      "--unit" if unit is None && k < args.length() => {
        unit = Some(
          match args[k] {
            "scalar" => Scalar
            "utf8" => Utf8
            "utf16" => Utf16
            _ => return None
          },
        )
        k += 1
      }
      "--conll" if format == Single && k < args.length() => {
        format = match args[k] {
          "BIO" => Columns(BIO)
          "BIOES" => Columns(BIOES)
          "BILOU" => Columns(BILOU)
          _ => return None
        }
        k += 1
      }
      "--threshold-bps" if k < args.length() && threshold is None => {
        let t = @string.parse_int(args[k]) catch { _ => return None }
        if t < 0 || t > 10000 {
          return None
        }
        threshold = Some(t)
        k += 1
      }
      _ if path is None && (arg == "-" || !arg.has_prefix("-")) =>
        path = Some(arg)
      _ => return None
    }
  }
  if (pretty && format == Lines) ||
    (fail_fast && format != Lines) ||
    (unit is Some(_) && !(format is Doccano(_) || format is Studio)) ||
    (threshold is Some(_) && (format == Single || format == Lines)) {
    return None
  }
  Some({
    path: path.unwrap_or("-"),
    format,
    pretty,
    fail_fast,
    threshold: threshold.unwrap_or(10000),
    unit: unit.unwrap_or(Scalar),
  })
}

///|
fn single_response(
  input : String,
  options : Options,
  gold~ : String = "",
) -> Json {
  let text = input.strip_prefix("\u{feff}").unwrap_or(input[:]).to_owned()
  if options.format is Doccano(_) || options.format is Studio {
    let request : Json = if options.format is Studio {
      {
        "mode": "label_studio",
        "unit": @json.to_json(options.unit),
        "input": @json.to_json(text),
        "threshold_bps": @json.to_json(options.threshold),
      }
    } else {
      {
        "mode": "doccano",
        "gold": @json.to_json(gold),
        "predicted": @json.to_json(text),
        "unit": @json.to_json(options.unit),
        "threshold_bps": @json.to_json(options.threshold),
      }
    }
    return @lib.review_json(request.stringify())
  }
  if options.format is Columns(scheme) {
    let docs = @lib.parse_conll(text, scheme~) catch {
      e =>
        return {
          "ok": false,
          "error": "Invalid CoNLL input",
          "detail": @json.to_json(e),
        }
    }
    let report = @lib.evaluate(docs, threshold_bps=options.threshold) catch {
      e =>
        return {
          "ok": false,
          "error": "Invalid document",
          "detail": @json.to_json(e),
        }
    }
    return { "ok": true, "report": @json.to_json(report) }
  }
  @lib.review_json(text)
}

///|
async fn batch(options : Options, next : async () -> String?) -> Int32 {
  let mut line = 0
  let mut rejected = 0
  let mut processed = 0
  while next() is Some(raw) {
    line += 1
    let text = if line == 1 {
      raw.strip_prefix("\u{feff}").unwrap_or(raw[:])
    } else {
      raw[:]
    }
    if text.trim().is_empty() {
      continue
    }
    let result = @lib.review_json(text.to_owned())
    let row : Map[String, Json] = Map([("line", @json.to_json(line))])
    if result is Object(fields) {
      for k, v in fields {
        row[k] = v
      }
    }
    @stdio.stdout.text.write("\{Json::object(row).stringify()}\n")
    processed += 1
    if !(result is { "ok": true, .. }) {
      rejected += 1
      if options.fail_fast {
        break
      }
    }
  }
  if processed == 0 {
    @stdio.stderr.text.write("No input records.\n")
    return 2
  }
  if rejected > 0 {
    @stdio.stderr.text.write(
      "\{rejected} rejected out of \{processed} processed.\n",
    )
    return 1
  }
  0
}

///|
async fn run(args : Array[String]) -> Int32 {
  if args == ["--help"] || args == ["-h"] {
    @stdio.stdout.text.write("\{USAGE}\n")
    return 0
  }
  if args == ["--example"] {
    @stdio.stdout.text.write("\{EXAMPLE}\n")
    return 0
  }
  guard parse_args(args) is Some(options) else {
    @stdio.stderr.text.write("\{USAGE}\n")
    return 2
  }
  if options.format == Lines {
    if options.path == "-" {
      return batch(options, () => @stdio.stdin.text.read_line())
    }
    let input = @fs.open(options.path, mode=ReadOnly)
    defer input.close()
    return batch(options, () => input.text.read_line())
  }
  let raw = if options.path == "-" {
    @stdio.stdin.text.read_all()
  } else {
    @fs.read_text(options.path)
  }
  if raw.trim().is_empty() {
    @stdio.stderr.text.write("No input records.\n")
    return 2
  }
  let result = if options.format is Doccano(path) {
    single_response(raw, options, gold=@fs.read_text(path))
  } else {
    single_response(raw, options)
  }
  let response = if options.pretty {
    result.stringify(indent=2)
  } else {
    result.stringify()
  }
  @stdio.stdout.text.write("\{response}\n")
  if result is { "ok": true, .. } {
    0
  } else {
    1
  }
}

///|
async fn main {
  let args = @env.args()
  let result = run(args[1:].to_owned()) catch {
    _ => {
      @stdio.stderr.text.write("Failed to read UTF-8 input or write output.\n") catch {
        _ => ()
      }
      2
    }
  }
  if result != 0 {
    @env.exit(result)
  }
}

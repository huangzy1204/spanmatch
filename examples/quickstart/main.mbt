///|
/// One small, typed example for each review workflow. All offsets are
/// half-open. No files, credentials, model or service are needed.
fn run() -> Unit raise {
  let city : @spanmatch.Span = { start: 3, stop: 5, label: "LOC", }
  let evidence = @spanmatch.check_evidence("小林去广州。", [city], [
    { quote: "广州", prefix: "去", suffix: "", label: "LOC", },
    { quote: "深圳", prefix: "", suffix: "", label: "LOC", },
  ])
  assert_true(evidence.rows[0].status is Exact)
  assert_true(evidence.rows[1].status is MissingQuote)
  println(
    "引文核对 · 命中 \{evidence.counts.tp}，原文未找到 \{evidence.counts.fp}",
  )

  let audit = @spanmatch.audit_redaction(6, [{ start: 0, stop: 2, }], [
    { start: 1, stop: 3, },
  ])
  assert_eq(audit.counts.fn_count, 1L)
  assert_eq(audit.counts.fp, 1L)
  println(
    "脱敏检查 · 漏遮 \{audit.counts.fn_count} 个位置，误遮 \{audit.counts.fp} 个位置",
  )

  let doc = @spanmatch.TaggedDocument::{
    id: "trip",
    gold: ["B-PER", "I-PER", "O", "B-LOC", "I-LOC", "O"],
    predicted: ["B-PER", "I-PER", "O", "B-LOC", "O", "O"],
  }.to_document()
  let strict = @spanmatch.evaluate([doc])
  let relaxed = @spanmatch.evaluate([doc], threshold_bps=5000)
  assert_eq(strict.micro.tp, 1L)
  assert_eq(relaxed.micro.tp, 2L)
  println(
    "实体配对 · 严格命中 \{strict.micro.tp}，50% 门槛命中 \{relaxed.micro.tp}",
  )

  let pair = @spanmatch.compare_models([
    {
      id: doc.id,
      size: doc.size,
      gold: doc.gold,
      a: doc.predicted,
      b: [{ start: 0, stop: 1, label: "PER", }, city],
    },
  ])
  let row = pair.documents[0]
  assert_eq(pair.unchanged, 1)
  assert_eq(pair.micro.delta_f1, 0.0)
  assert_eq(row.gained, [1])
  assert_eq(row.lost, [0])
  println(
    "模型对比 · F1 持平，新命中 \{row.gained.length()}，丢失 \{row.lost.length()}",
  )
}

///|
fn main {
  run() catch {
    _ => abort("The quickstart returned an unexpected result")
  }
}

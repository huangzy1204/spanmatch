///|
test "CoNLL accepts LF, CRLF, BOM, multiple separators, optional token and POS" {
  let rows = @spanmatch.parse_conll(
    "\u{feff}东\tNR\tB-LOC\tB-LOC\r\n莞 NR    I-LOC O\r\n \t\r\n\r\nO O\n",
  )
  assert_eq(rows.length(), 2)
  assert_eq(rows[0].id, "line-1")
  assert_eq(rows[1].id, "line-5")
  assert_eq(rows[1].size, 1)
  assert_true(rows[0].gold == [span(0, 2, label="LOC")])
  assert_eq(@spanmatch.evaluate(rows).micro.tp, 0L)
  assert_eq(@spanmatch.evaluate(rows, threshold_bps=5000).micro.tp, 1L)
}

///|
test "CoNLL boundaries are independent even without a trailing newline" {
  let docs = @spanmatch.parse_conll(
    "-DOCSTART- -X- O O\n\nS-A S-A\n-DOCSTART-\nS-B O",
    scheme=BIOES,
  )
  assert_eq(docs.length(), 2)
  assert_eq(docs[1].id, "line-5")
  let r = @spanmatch.evaluate(docs)
  assert_eq(r.micro.tp, 1L)
  assert_eq(r.micro.fn_count, 1L)
}

///|
test "CoNLL errors use physical line numbers and disclose no raw token" {
  assert_true(
    (Ok(@spanmatch.parse_conll(" \n\n")) catch { e => Err(e) })
    is Err(NoSentences),
  )
  assert_true(
    (Ok(@spanmatch.parse_conll("x O O\n\ny")) catch { e => Err(e) })
    is Err(MissingColumn(3)),
  )
  assert_true(
    (Ok(@spanmatch.parse_conll("O O\n\nz I-X O")) catch { e => Err(e) })
    is Err(BadGoldTag(3)),
  )
  assert_true(
    (Ok(@spanmatch.parse_conll("O O\n\nz O B-Z\nk O I-Z", scheme=BILOU)) catch {
      e => Err(e)
    })
    is Err(BadPredictedTag(3)),
  )
}

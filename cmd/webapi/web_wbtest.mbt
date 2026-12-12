///|
test "web adapter returns a JSON envelope" {
  assert_true(
    score("{\"threshold_bps\":0,\"documents\":[]}").contains("\"ok\":true"),
  )
}

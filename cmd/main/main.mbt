///|
/// No argument runs a counterexample. One argument scores a JSON request.
fn main {
  let args = @env.args()
  let example =
    #|{"threshold_bps":3000,"documents":[{"id":"pairs","size":10,
    #| "gold":[{"label":"X","start":0,"stop":6},{"label":"X","start":6,"stop":10}],
    #| "predicted":[{"label":"X","start":0,"stop":10},{"label":"X","start":0,"stop":3}]}]}
  if args.length() > 2 {
    println("Usage: moon run cmd/main -- '<json>'")
    @env.exit(2)
  }
  let output = @spanmatch.evaluate_json(
    if args.length() == 2 {
      args[1]
    } else {
      example
    },
  )
  println(output)
  let response = @json.parse(output[:]) catch { _ => @env.exit(2) }
  guard response is { "ok": true, .. } else { @env.exit(2) }
}

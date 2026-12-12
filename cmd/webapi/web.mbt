///|
/// Export to JavaScript without tying the core library to the DOM.
#export_name("scoreSpans")
pub fn score(input : String) -> String {
  @spanmatch.evaluate_json(input)
}

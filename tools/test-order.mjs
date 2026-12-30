// Check model attribution, beyond objective optimality. Relabelling or
// sorting both inputs in this test would hide the bug we want to detect.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync('_build/js/release/build/cmd/webapi/webapi.js');
const { scoreSpans } = await import('data:text/javascript;base64,' + source.toString('base64'));
const size = 6,
  spans = [];
for (let i = 0; i < size; i++)
  for (let j = i + 1; j <= size; j++) spans.push({ start: i, stop: j, label: 'L' });
const refs = [];
for (const x of spans)
  for (const y of spans)
    for (const z of spans) if (x.stop <= y.start && y.stop <= z.start) refs.push([x, y, z]);
function report(samples, threshold_bps) {
  const response = JSON.parse(scoreSpans(JSON.stringify({ mode: 'compare', threshold_bps, samples })));
  assert.ok(response.ok);
  return response.report.documents;
}
let tested = 0;
for (const threshold_bps of [10000, 7500, 5000, 4000, 2500, 0])
  for (const order of ['spatial', 'middle-first']) {
    let cases = 0;
    let samples = [];
    function flush() {
      const rows = report(samples, threshold_bps);
      assert.equal(rows.length, samples.length);
      for (const [index, row] of rows.entries()) {
        const detail = () => JSON.stringify({ threshold_bps, input: samples[index], row });
        if (row.gained.length || row.lost.length || row.change.delta_f1 !== 0) assert.fail(detail());
        assert.deepEqual(row.change.a, row.change.b);
        assert.equal(row.both_missed.length, 3 - row.change.a.tp);
        const original = row.extra_a.map((x) => samples[index].a[x]);
        const reversed = row.extra_b.map((x) => samples[index].b[x]).reverse();
        if (JSON.stringify(original) !== JSON.stringify(reversed)) assert.fail(detail());
      }
      cases += rows.length;
      samples = [];
    }
    for (const [x, y, z] of refs) {
      const gold = order === 'spatial' ? [x, y, z] : [y, x, z];
      for (let i = 0; i < spans.length; i++)
        for (let j = i + 1; j < spans.length; j++) {
          samples.push({
            id: 't' + (cases + samples.length),
            size,
            gold,
            a: [spans[i], spans[j]],
            b: [spans[j], spans[i]],
          });
          if (samples.length === 160) flush();
        }
    }
    if (samples.length) flush();
    assert.equal(cases, 17640);
    tested += cases;
  }
assert.equal(tested, 211680);
console.log('Permutation checks passed: ' + tested + ' cases, 6 thresholds, 2 reference orders.');

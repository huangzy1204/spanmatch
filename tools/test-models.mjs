// Test recorded model outputs without a network, Python or model downloads.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const fixture = (path) => readFileSync('example/' + path, 'utf8');
const annotations = fixture('segmentation-input.tsv').trim().split(/\r?\n/);
const request = JSON.parse(fixture('segmentation.json'));
const summary = JSON.parse(fixture('segmenters.json'));
assert.equal(request.samples.length, 24);
assert.equal(annotations.length, request.samples.length);
assert.deepEqual(summary.models, request.models);
assert.equal(summary.benchmark.sentences, 500);
assert.equal(summary.benchmark.equal_f1_changed_hits.length, 24);
for (const [i, row] of request.samples.entries()) {
  const [id, tokens] = annotations[i].split('\t');
  assert.equal(id, row.id);
  const chars = Array.from(row.text);
  assert.equal(chars.length, row.size);
  for (const side of ['gold', 'a', 'b']) {
    let pos = 0;
    const words = [];
    for (const s of row[side]) {
      assert.ok(s.start === pos && s.stop > s.start && s.stop <= row.size && s.label === 'W');
      words.push(chars.slice(s.start, s.stop).join(''));
      pos = s.stop;
    }
    assert.equal(pos, row.size);
    if (side === 'gold') assert.equal(words.join(' '), tokens);
  }
}

const source = readFileSync('_build/js/release/build/cmd/webapi/webapi.js');
const { scoreSpans } = await import('data:text/javascript;base64,' + source.toString('base64'));
const js = JSON.parse(scoreSpans(JSON.stringify(request)));
const cli = spawnSync(
  resolve('_build/native/release/build/cmd/spanmatch/spanmatch.exe'),
  ['example/segmentation.json'],
  { encoding: 'utf8', timeout: 30000 }
);
assert.equal(cli.status, 0, cli.stderr);
assert.deepEqual(js, JSON.parse(cli.stdout));
assert.equal(js.ok, true);
assert.deepEqual(js.report.micro, summary.illustration.micro);
assert.deepEqual(js.interval, summary.illustration.interval);
for (const [k, n] of Object.entries(summary.illustration.movement)) assert.equal(js.report[k], n);
const ties = js.report.documents.filter(
  (d) => d.change.delta_f1 === 0 && d.gained.length && d.lost.length
);
assert.deepEqual(
  ties.map((t) => t.id),
  ['C05']
);
assert.deepEqual(ties[0].gained, [5, 6]);
assert.deepEqual(ties[0].lost, [7, 8]);
assert.ok(!cli.stdout.includes('长江'));
console.log('Model fixtures passed: boundaries, token text, counts, tied regression, JS and native.');

const [schema, ...entries] = fixture('segmenter-scores.tsv')
  .trim()
  .split(/\r?\n/)
  .map((s) => s.split('\t'));
const perSentence = entries.map((row) =>
  Object.fromEntries(schema.map((name, i) => [name, i ? Number(row[i]) : row[i]]))
);
const population = summary.benchmark;
assert.equal(perSentence.length, population.sentences);
assert.equal(new Set(perSentence.map((r) => r.id)).size, population.sentences);
const sum = (fn) => perSentence.reduce((n, r) => n + fn(r), 0);
for (const model of ['a', 'b']) {
  const side = population.micro[model];
  for (const row of perSentence) {
    const tp = row[model + '_tp'],
      fp = row[model + '_fp'];
    assert.equal(row[model + '_f1'], (2 * tp) / (row.gold + tp + fp));
    assert.equal(row.b_tp - row.a_tp, row.gained - row.lost);
  }
  assert.equal(
    sum((r) => r[model + '_tp']),
    side.tp
  );
  assert.equal(
    sum((r) => r[model + '_fp']),
    side.fp
  );
  assert.equal(sum((r) => r.gold) - side.tp, side.fn);
}
assert.equal(
  sum((r) => r.gained),
  population.gained
);
assert.equal(
  sum((r) => r.lost),
  population.lost
);
assert.deepEqual(
  perSentence.filter((r) => r.a_f1 === r.b_f1 && (r.gained || r.lost)).map((r) => r.id),
  population.equal_f1_changed_hits
);
console.log('Validated all 500 sentence summaries and changed hits.');

const pairCurve = JSON.parse(
  scoreSpans(JSON.stringify({ mode: 'comparison_curve', samples: request.samples }))
);
assert.deepEqual(pairCurve.report, summary.illustration.curve);
assert.equal(population.curve.length, 21);
assert.deepEqual(population.curve.at(-1).change, population.micro);
for (const [i, p] of pairCurve.report.entries()) {
  const from = p.threshold_bps,
    to = (pairCurve.report[i + 1]?.threshold_bps ?? 10001) - 1;
  for (const t of [from, to]) {
    const r = JSON.parse(
      scoreSpans(JSON.stringify({ ...request, threshold_bps: t, bootstrap: false }))
    );
    assert.deepEqual(r.report.micro, p.change);
  }
}
console.log('Cross-checked real comparison curves at both ends of every example interval.');

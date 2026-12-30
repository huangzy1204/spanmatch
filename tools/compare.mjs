// Independent, exhaustive small-instance oracle. Only the JSON ABI is shared.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const file = readFileSync('_build/js/release/build/cmd/webapi/webapi.js');
const { scoreSpans } = await import('data:text/javascript;base64,' + file.toString('base64'));
const seed = 0x12ab9a6d;
let state = seed;
function rand(n) {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) % n;
}
function quality(g, p, t) {
  if (g.label !== p.label) return -1;
  const n = Math.max(0, Math.min(g.stop, p.stop) - Math.max(g.start, p.start));
  const d = g.stop - g.start + p.stop - p.start - n;
  if (!n || 10000n * BigInt(n) < BigInt(t) * BigInt(d)) return -1;
  return Number((1000000n * BigInt(n)) / BigInt(d));
}
function brute(doc, t) {
  const rows = doc.gold.map((g) => doc.predicted.map((p) => quality(g, p, t)));
  let count = -1,
    sum = -1;
  function visit(i, used, hits, weight) {
    if (i === rows.length) {
      if (hits > count || (hits === count && weight > sum)) {
        count = hits;
        sum = weight;
      }
      return;
    }
    visit(i + 1, used, hits, weight);
    for (let j = 0; j < rows[i].length; j++) {
      if (used & (1 << j) || rows[i][j] < 0) continue;
      visit(i + 1, used | (1 << j), hits + 1, weight + rows[i][j]);
    }
  }
  visit(0, 0, 0, 0);
  return [count, sum];
}
function batch(documents, threshold_bps) {
  const json = JSON.stringify({ documents, threshold_bps });
  const result = JSON.parse(scoreSpans(json));
  assert.equal(result.ok, true, result.error);
  const rows = result.report.documents;
  assert.equal(rows.length, documents.length);
  let tp = 0,
    fp = 0,
    fn = 0;
  for (const [k, d] of documents.entries()) {
    const row = rows[k];
    const want = brute(d, threshold_bps);
    const got = [row.hits.length, row.hits.reduce((s, h) => s + h.iou_ppm, 0)];
    const at = JSON.stringify([d, threshold_bps, row]);
    assert.deepEqual(got, want, at);
    const unusedG = new Set(d.gold.keys()),
      unusedP = new Set(d.predicted.keys());
    for (const h of row.hits) {
      assert.ok(unusedG.delete(h.gold) && unusedP.delete(h.predicted), at);
      assert.equal(h.iou_ppm, quality(d.gold[h.gold], d.predicted[h.predicted], threshold_bps), at);
      assert.ok(h.overlap > 0 && h.union_size >= h.overlap);
    }
    assert.deepEqual([...unusedG], row.missed, at);
    assert.deepEqual([...unusedP], row.extra, at);
    tp += row.hits.length;
    fp += unusedP.size;
    fn += unusedG.size;
  }
  const m = result.report.micro;
  assert.deepEqual([m.tp, m.fp, m.fn], [tp, fp, fn]);
  assert.equal(m.f1, tp ? (2 * tp) / (2 * tp + fp + fn) : 0);
}
const thresholds = [0, 1, 1000, 2500, 3333, 3334, 4999, 5000, 5001, 6667, 7500, 9000, 9999, 10000];
const small = [];
for (let i = 0; i < 3; i++)
  for (let j = i + 1; j <= 3; j++) small.push({ start: i, stop: j, label: 'a' });
const pairs = small.flatMap((x) => small.map((y) => [x, y]));
const all = pairs.flatMap((gold, i) =>
  pairs.map((predicted, j) => ({ id: i + '-' + j, size: 3, gold, predicted }))
);
for (const t of thresholds) batch(all, t);
const rounds = 100,
  per = 100;
for (let i = 0; i < rounds; i++) {
  const t = i % 2 ? thresholds[rand(thresholds.length)] : rand(10001);
  const documents = Array.from({ length: per }, (_, k) => {
    const size = 1 + rand(40);
    const labels = 1 + rand(3);
    function gen() {
      const start = rand(size);
      return { start, stop: start + 1 + rand(size - start), label: ['中文', 'x', '🌤'][rand(labels)] };
    }
    const gold = Array.from({ length: rand(7) }, gen);
    const predicted = Array.from({ length: rand(7) }, () =>
      gold.length && rand(5) === 0 ? gold[rand(gold.length)] : gen()
    );
    return { id: 'case' + k, size, gold, predicted };
  });
  batch(documents, t);
}
// Vary the multiplicities on the two sides independently. The oracle
// enumerates individual indices, never the compressed graph used by the library.
const groups = 64,
  groupSize = 64;
for (let round = 0; round < groups; round++) {
  const t = round % 2 === 0 ? rand(7001) : thresholds[round % thresholds.length];
  batch(
    Array.from({ length: groupSize }, (_, i) => {
      function repeated() {
        const pool = Array.from({ length: 2 + rand(2) }, () => {
          const start = rand(7);
          return { start, stop: start + 1 + rand(10 - start), label: rand(6) ? 'X' : 'Y' };
        });
        const n = 4 + rand(3);
        return Array.from({ length: n }, () => pool[rand(pool.length)]);
      }
      return { id: 'copies-' + i, size: 10, gold: repeated(), predicted: repeated() };
    }),
    t
  );
}
const grid = all.length * thresholds.length,
  random = rounds * per,
  repeated = groups * groupSize;
console.log(
  JSON.stringify({
    seed,
    ordered_pairs: all.length,
    thresholds: thresholds.length,
    grid,
    random,
    repeated,
    total: grid + random + repeated,
    disagreements: 0,
  })
);

// The optimal cardinality can only drop after an actual overlap ratio.
// Build those breakpoints independently with integers, then brute-force
// every matching at each possible change for several multi-document batches.
let curves = 0,
  checks = 0;
for (let batchId = 0; batchId < 100; batchId++) {
  const cuts = new Set([0, 10000]);
  const docs = Array.from({ length: 4 }, (_, i) => {
    function make() {
      const start = rand(10);
      return { start, stop: start + 1 + rand(10 - start), label: rand(3) ? 'X' : 'Y' };
    }
    const gold = Array.from({ length: 1 + rand(5) }, make);
    const predicted = Array.from({ length: 1 + rand(5) }, make);
    for (const g of gold)
      for (const p of predicted) {
        const w = quality(g, p, 0);
        if (w >= 0 && w < 1000000) cuts.add(1 + Math.floor(w / 100));
      }
    return { id: String(i), size: 10, gold, predicted };
  });
  const expected = [];
  for (const t of [...cuts].sort((x, y) => x - y)) {
    const tp = docs.reduce((n, d) => n + brute(d, t)[0], 0);
    checks++;
    if (expected.at(-1)?.[1] !== tp) expected.push([t, tp]);
  }
  const curve = JSON.parse(scoreSpans(JSON.stringify({ mode: 'curve', documents: docs })));
  assert.ok(curve.ok);
  assert.deepEqual(
    curve.report.map((p) => [p.threshold_bps, p.counts.tp]),
    expected
  );
  curves++;
}
console.log('Threshold curves cross-checked:', curves, 'batches,', checks, 'thresholds.');

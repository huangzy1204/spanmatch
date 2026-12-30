// Compare release numbers, never lexicographic strings (rc10 > rc3).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

function supported(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/.exec(version);
  if (!match) return false;
  const [, major, minor, patch, suffix] = match;
  if (Number(major) !== 1) return Number(major) > 1;
  if (Number(minor) > 0 || Number(patch) > 0 || !suffix) return true;
  const rc = /^rc\.?([0-9]+)$/.exec(suffix);
  return rc !== null && Number(rc[1]) >= 3;
}

for (const version of ['1.0.0-rc2+build', '0.1.20261207','1.0.0-beta','unknown']) {
  assert.equal(supported(version), false);
}
for (const version of ['v1.0.0-rc3+59b6157b9','1.0.0-rc10','1.0.0','1.1.0']) {
  assert.equal(supported(version), true);
}
const compiler = execFileSync('moonc', ['-v'], {encoding:'utf8'}).trim().split(/\s+/)[0];
if (!supported(compiler)) throw Error('Spanmatch requires moonc >= 1.0.0-rc3. Detected '+compiler);
console.log('Compiler check passed:',compiler);

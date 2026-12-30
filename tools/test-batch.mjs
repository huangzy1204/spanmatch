import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const call=(input,args=[])=>spawnSync(process.execPath,['tools/batch.mjs',...args],
 {input,encoding:'utf8',maxBuffer:5*1024*1024,timeout:20000});
const lines=r=>r.stdout.trim().split('\n').map(s=>JSON.parse(s));
const valid=readFileSync('example/checks.jsonl','utf8').trim().split(/\r?\n/);
const src=['\uFEFF'+valid[0],'','{"private_unparsed_fragment"',' ',valid[1],valid[2]].join('\r\n');
const file=call('',['example/checks.jsonl']);
assert.equal(file.status,0,file.stderr);
const cases=lines(file);
assert.equal(cases[0].report.counts.fp,3);
assert.deepEqual(cases[1].report.missed,[{start:11,stop:13}]);
assert.equal(cases[2].report.improved,1);
assert.equal(cases[2].report.regressed,1);
assert.equal(cases[2].interval.samples,2);
const mixed=call(src);
assert.equal(mixed.status,1);
assert.deepEqual(lines(mixed).map(r=>[r.line,r.ok]),[[1,true],[3,false],[5,true],[6,true]]);
assert.ok(!mixed.stdout.includes('图书馆')&&!mixed.stdout.includes('private_unparsed_fragment'));
assert.ok(!mixed.stderr.includes('private_unparsed_fragment'));
const early=call(src,['--fail-fast','-']);
assert.equal(early.status,1);
assert.equal(lines(early).length,2);
assert.equal(call('',['example/no-such-file']).status,2);
assert.equal(call(' \n\n').status,2);
const long=call(JSON.stringify({mode:'evidence',threshold_bps:10000,
    text:'甲'.repeat(100000)+'🍵',gold:[{start:100000,stop:100001,label:'x'}],
    claims:[{quote:'🍵',prefix:'甲',suffix:'',label:'x'}]}));
assert.equal(long.status,0);
assert.equal(lines(long)[0].report.counts.tp,1);
const many=call((valid[1]+'\n').repeat(2000));
assert.equal(many.status,0);
assert.equal(lines(many).at(-1).line,2000);
const broken=Buffer.concat([Buffer.from('{"mode":"evidence","text":"secret'),Buffer.from([0xc0,0x81]),
  Buffer.from('","threshold_bps":0,"claims":[],"gold":[]}\n')]);
for(const bytes of [broken,Buffer.from([0xe8,0xbf])]) {
  const r=call(bytes);
  assert.equal(r.status,2);
  assert.equal(r.stdout,'');
  assert.ok(r.stderr.includes('UTF-8')&&!r.stderr.includes('secret'));
}
const stop=call(Buffer.concat([Buffer.from('invalid\n'),broken]),['--fail-fast']);
assert.equal(stop.status,1);
assert.deepEqual(lines(stop).map(r=>r.line),[1]);
console.log('Batch CLI passed: strict UTF-8, file/stdin, first-error exit, redaction, evidence, bootstrap, BOM/CRLF, 100k Unicode row, 2000-line pipe.');

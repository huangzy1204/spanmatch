import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';

const executable=resolve('_build/native/release/build/cmd/spanmatch/spanmatch.exe');
const fixture=file=>readFileSync('example/'+file,'utf8');
function call(args=[],input='',status=0) {
  const result=spawnSync(executable,args,{input,encoding:'utf8',timeout:15000,maxBuffer:16*1024*1024});
  assert.ifError(result.error);
  assert.equal(result.status,status,JSON.stringify(args)+' '+result.stderr);
  return result.stdout;
}
const rows=s=>s.trim().split(/\r?\n/).map(r=>JSON.parse(r));
assert.match(call(['--help']),/--threshold-bps/);
assert.equal(JSON.parse(call([],call(['--example']))).ok,true);
for(const [inFile,outFile] of [['input.json','report.json'],['entities.json','entities-report.json']]){
  const expected=JSON.parse(fixture(outFile));
  assert.deepEqual(JSON.parse(call(['example/'+inFile,'--pretty'])),expected);
  assert.deepEqual(JSON.parse(call(['-'],'\ufeff'+fixture(inFile))),expected);
}
const native=rows(call(['--jsonl','example/checks.jsonl']));
const js=spawnSync(process.execPath,['tools/batch.mjs','example/checks.jsonl'],{encoding:'utf8',timeout:15000});
assert.equal(js.status,0,js.stderr);
assert.deepEqual(native,rows(js.stdout));
const mix='\ufeff'+fixture('checks.jsonl').trim().split(/\r?\n/).join('\r\n\r\n{invalid_private_text\r\n');
const mixed=call(['--jsonl'],mix,1);
assert.ok(!mixed.includes('invalid_private_text'));
assert.deepEqual(rows(mixed).map(r=>[r.line,r.ok]),[[1,true],[3,false],[4,true],[6,false],[7,true]]);
assert.equal(rows(call(['--jsonl','--fail-fast'],mix,1)).length,2);
const conll=JSON.parse(call(['--conll','BIO','example/locations.conll']));
assert.deepEqual(conll.report.micro,JSON.parse(fixture('entities-report.json')).report.micro);
assert.equal(JSON.parse(call(['--conll','BIO','--threshold-bps','5000'],fixture('locations.conll'))).report.micro.f1,1);
// Cross-check file, typed JSON and web paths without exposing token text.
for(const scheme of ['BIO','BIOES','BILOU']){
  const input=scheme==='BIO'?fixture('locations.conll'):
    '例 '+(scheme==='BIOES'?'S':'U')+'-CITY O\n\n词 O O';
  for(const threshold_bps of [0,5000,10000]) {
    const req=JSON.stringify({mode:'conll',input,scheme,threshold_bps});
    const typed=JSON.parse(call([],req));
    const viaFile=JSON.parse(call(['--conll',scheme,'--threshold-bps',String(threshold_bps)],input));
    const js=spawnSync(process.execPath,['tools/batch.mjs'],{input:req,encoding:'utf8',timeout:15000});
    assert.equal(js.status,0,js.stderr);
    assert.deepEqual(JSON.parse(js.stdout),{line:1,...typed});
    assert.deepEqual(typed.report,viaFile.report);
    assert.ok(!JSON.stringify(typed).includes('例'));
  }
}
const bad=call(['--conll','BIO'],'代号 I-NAME O',1);
assert.match(bad,/BadGoldTag/);
assert.ok(!bad.includes('代号'));
for(const args of [['--conll','bad'],['--jsonl','--pretty'],['--bad'],['missing-example.json']])call(args,'',2);
for(const args of [[],['--jsonl']]) call(args,'  \r\n',2);
assert.match(call([],'{',1),/"ok":false/);
const invalidUTF8=Buffer.concat([Buffer.from('{"text":"'),Buffer.from([0xc0,0x81]),Buffer.from('"}\n')]);
for(const args of [[],['--jsonl']])assert.equal(call(args,invalidUTF8,2),'');
console.log('Native CLI passed: strict UTF-8, help, examples, malformed input, exit status, file and stdin, JSONL, CoNLL, JS parity.');

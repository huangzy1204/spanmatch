// Each implementation receives the same wire request with exactly one document.
// Optional argument: path to the trusted JS artifact from an earlier local build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

async function scorer(path) {
  const js=readFileSync(path);
  return (await import('data:text/javascript;base64,'+js.toString('base64'))).scoreSpans;
}
const score=await scorer('_build/js/release/build/cmd/webapi/webapi.js');
const before=process.argv[2] ? await scorer(process.argv[2]) : null;
function makeRequest(count) {
  const chunks=[],gold=[],claims=[];
  let start=0;
  for(let i=0;i<count;i++){
    const quote='证据'+i+'🙂';
    const prefix='【',suffix='】';
    const row=prefix+quote+suffix;
    const block=row+'内容'.repeat(10);
    chunks.push(block);
    gold.push({label:'fact',start:start+1,stop:start+Array.from(row).length-1});
    claims.push({label:'fact',quote,prefix,suffix});
    start+=Array.from(block).length;
  }
  const text=chunks.join('')+'字'.repeat(100000-start);
  assert.equal(Array.from(text).length,100000);
  return JSON.stringify({mode:'evidence',text,claims,gold,threshold_bps:10000});
}
function time(fn,input,expected) {
  const times=[];
  for(let r=-2;r<7;r++){
    const start=performance.now();
    const output=fn(input);
    const end=performance.now();
    if(output!==expected)throw Error('Contradictory JSON output');
    if(r>=0)times.push(end-start);
  }
  return Number(times.sort((a,b)=>a-b)[3].toFixed(3));
}
const rows=[];
for(const queries of [1,16,128,512]){
  const payload=makeRequest(queries),expected=score(payload);
  const {ok,report}=JSON.parse(expected);
  assert.ok(ok);
  assert.equal(report.counts.tp,queries);
  assert.equal(report.counts.f1,1);
  const row={queries,median_ms:time(score,payload,expected)};
  if(before){
    row.previous_ms=time(before,payload,expected);
    row.speedup=Number((row.previous_ms/row.median_ms).toFixed(2));
  }
  rows.push(row);
}
console.log(JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,scalars:100000,warmups:2,repeats:7,rows},null,2));

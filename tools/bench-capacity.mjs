// Run each scale in a separate Node process. Peak RSS includes the runtime,
// module import, wire decoding, solving, and JSON serialization.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';

const [baseline, scenario, repetitions] = process.argv.slice(2);
if (scenario) {
  const source=readFileSync(baseline);
  const {scoreSpans}=await import('data:text/javascript;base64,'+source.toString('base64'));
  const n=Number(repetitions);
  const interval=(start,stop)=>({start,stop,label:'X'});
  const repeats=(odd,even)=>Array.from({length:n*2},(_,i)=>i%2?odd:even);
  const same=scenario==='repeated';
  const gold=same ? repeats(interval(6,10),interval(0,6)) :
    Array.from({length:n},(_,i)=>interval(i,i+3*n));
  const predicted=same ? repeats(interval(0,3),interval(0,10)) :
    Array.from({length:n},(_,i)=>interval(i+1,i+3*n+1));
  const input=JSON.stringify({threshold_bps:3000,documents:[{id:'bench',size:n*5,gold,predicted}]});
  let ms=[];
  for(let round=-1;round<5;round++){
    const start=performance.now();
    const result=scoreSpans(input);
    const duration=performance.now()-start;
    const {ok, report}=JSON.parse(result);
    assert.ok(ok);
    assert.equal(report.micro.tp,gold.length);
    if(same)assert.equal(report.documents[0].hits.reduce((s,h)=>s+h.iou_ppm,0),900000*n);
    if(round>=0)ms.push(duration);
  }
  console.log(JSON.stringify({median_ms:+ms.sort((a,b)=>a-b)[2].toFixed(3),
    process_peak_rss_kib:process.resourceUsage().maxRSS}));
} else {
  function run(module,kind,n) {
    const result=spawnSync(process.execPath,[fileURLToPath(import.meta.url),module,kind,String(n)],
      {encoding:'utf8',timeout:60000});
    assert.ifError(result.error);
    assert.equal(result.status,0,result.stderr.slice(-250));
    return JSON.parse(result.stdout);
  }
  const rows=[];
  for(const [kind,n] of [['repeated',150],['repeated',5000],['distinct',120],['distinct',250]]) {
    const row={kind,per_side:kind==='repeated'?2*n:n,
      current:run('_build/js/release/build/cmd/webapi/webapi.js',kind,n)};
    if(baseline&&n<5000)row.previous=run(baseline,kind,n);
    rows.push(row);
  }
  console.log(JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,rows},null,2));
}

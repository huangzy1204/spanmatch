import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const {scoreSpans}=await import('data:text/javascript;base64,'+
  readFileSync('_build/js/release/build/cmd/webapi/webapi.js').toString('base64'));
const results=[];
for(const [kind,n,threshold_bps] of [['sparse',10000,5000],['duplicates',10000,10000],['dense',120,2500]]){
  const a=Array.from({length:n},(_,i)=>({label:'A',start:kind==='sparse'?i*5:0,
    stop:kind==='sparse'?i*5+4:kind==='dense'?500+i:10}));
  const payload=JSON.stringify({threshold_bps,documents:[{id:kind,size:5*n+500,gold:a,predicted:[...a].reverse()}]});
  const times=[];
  for(let round=-2;round<9;round++){
    const t=performance.now();
    const r=JSON.parse(scoreSpans(payload));
    const took=performance.now()-t;
    assert.equal(r.report.micro.tp,n);
    for(const h of r.report.documents[0].hits)assert.equal(h.iou_ppm,1000000);
    if(round>=0)times.push(took);
  }
  const median=times.slice().sort((a,b)=>a-b)[4];
  results.push({kind,n_per_side:n,threshold_bps,median_ms:+median.toFixed(2),runs_ms:times.map(t=>+t.toFixed(2))});
}
console.log(JSON.stringify({environment:[process.platform,process.arch,process.version],results},null,2));

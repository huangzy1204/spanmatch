#!/usr/bin/env node
// Stream independent requests, one JSON object per line. Never print raw input.
import {createReadStream, readFileSync} from 'node:fs';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {stdin,stdout,stderr} from 'node:process';
const args=process.argv.slice(2);
const usage='Usage: node tools/batch.mjs [--fail-fast] [requests.jsonl|-]\n';
const failFast=args.includes('--fail-fast');
const paths=args.filter(s=>s!=='--fail-fast');
if(args.includes('--help')) {stdout.write(usage);process.exit(0)}
if(paths.length>1 || paths.some(p=>p.startsWith('-')&&p!=='-')) {stderr.write(usage);process.exit(2)}
const path=paths[0]??'-';
const api=new URL('../_build/js/release/build/cmd/webapi/webapi.js',import.meta.url);
let score;
try {
  const js=readFileSync(api);
  ({scoreSpans:score}=await import('data:text/javascript;base64,'+js.toString('base64')));
} catch {
  stderr.write('Build the JS target first: moon build --target js --release\n');
  process.exit(2);
}
const input=path==='-'?stdin:createReadStream(path);
const rl=createInterface({input,crlfDelay:Infinity});
let line=0,failed=0,processed=0;
try{
  for await(const raw of rl){
    line++;
    const data=line===1?raw.replace(/^\uFEFF/,''):raw;
    if(!data.trim())continue;
    let response;
    try {response=JSON.parse(score(data))}
    catch {response={ok:false,error:'Scorer failed on this row'}}
    if(!stdout.write(JSON.stringify({line,...response})+'\n'))await once(stdout,'drain');
    processed++;
    if(!response.ok){
      failed++;
      if(failFast) break;
    }
  }
  if(!processed){stderr.write('No input records.\n');process.exitCode=2}
  else if(failed){stderr.write(failed+' rejected out of '+processed+' processed.\n');process.exitCode=1}
}catch {
  stderr.write('Could not process input stream.\n');process.exitCode=2;
}finally{
  rl.close();input.destroy()
}

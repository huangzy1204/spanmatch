// Run from the root after: moon build --target js --release
import {readFileSync, writeFileSync} from 'node:fs';
let js=readFileSync('_build/js/release/build/cmd/webapi/webapi.js','utf8');
const end=/export\s*\{\s*([\w$]+)\s+as\s+scoreSpans\s*\}\s*;?\s*$/;
if(!end.test(js)||/<\/script/i.test(js))throw Error('Check ESM wrapper before embedding');
js=js.replace(end,'return $1;');
const html=readFileSync('demo/page.html','utf8');
writeFileSync('demo/index.html',html.replace('/* compiled module */',()=>js));
const notices=['LICENSE','NOTICE'].map(p=>readFileSync(p,'utf8').replaceAll('&','&amp;').replaceAll('<','&lt;')).join('\n');
writeFileSync('demo/index.html',readFileSync('demo/index.html','utf8').replace('</main>',()=>'<details><summary>开源许可和第三方声明</summary><pre style="font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere">'+notices+'</pre></details></main>'));

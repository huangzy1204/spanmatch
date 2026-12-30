// Run from the root after: moon build --target js --release
import {readFileSync, writeFileSync} from 'node:fs';
const read=file=>readFileSync(file,'utf8');
const modes=[['evidence','引文核对'],['redaction','脱敏检查'],['compare','模型对比'],['tags','实体识别']];
let js=read('_build/js/release/build/cmd/webapi/webapi.js');
const end=/export\s*\{\s*([\w$]+)\s+as\s+scoreSpans\s*\}\s*;?\s*$/;
if(!end.test(js)||/<\/script/i.test(js))throw Error('Check ESM wrapper before embedding');
js=js.replace(end,'return $1;');
const notices=['LICENSE','NOTICE'].map(p=>read(p).replaceAll('&','&amp;').replaceAll('<','&lt;')).join('\n');
const code=['workbench',...modes.map(([id])=>id)].map(id=>read('demo/'+id+'.js')).join('\n');
const page=read('demo/page.html')
 .replace('/* compiled module */',()=>js)
 .replace('/* workbench styles */',()=>read('demo/workbench.css'))
 .replace('/* workspace code */',()=>code+'\nactivate("spans");')
 .replace('<!-- modes -->',()=>modes.map(([id,title])=>'<button data-mode="'+id+'">'+title+'</button>').join(''))
 .replace('<!-- workspaces -->',()=>modes.map(([id])=>read('demo/'+id+'.html')).join('\n'))
 .replace('</main>',()=>'<details><summary>开源许可和第三方声明</summary><pre style="font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere">'+notices+'</pre></details></main>');
writeFileSync('demo/index.html',page);

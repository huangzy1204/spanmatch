const labs={spans:{reset:()=>select(0),report:()=>snapshot}};
let mode='spans';
function activate(id) {
  mode=id;
  document.querySelectorAll('#modes button').forEach(el=>{
    const selected=el.dataset.mode===id;
    el.setAttribute('aria-pressed',selected);
    $(el.dataset.mode).hidden=!selected;
  });
  $('save').disabled=!labs[id].report();
  $('status').textContent='';
}
document.querySelectorAll('#modes button').forEach(el=>el.onclick=()=>activate(el.dataset.mode));
$('reset').onclick=()=>{labs[mode].reset();activate(mode)};
$('save').onclick=()=>{
 const rpt=labs[mode].report();
 if(rpt)download(rpt,mode==='spans'?'spanmatch':'spanmatch-'+mode);
};
function runReview(req){
 const response=JSON.parse(scoreSpans(JSON.stringify(req)));
 if(!response.ok){
   const [code,line,column]=response.detail||[];
   if(code==='DuplicateField')throw Error('第 '+line+' 行，第 '+column+' 列有重复字段。请删除重复定义后重试。');
   if(code==='InvalidJson')throw Error('第 '+line+' 行附近的 JSON 格式有误。');
   if(code==='InvalidRecord')throw Error('第 '+line+' 条记录格式有误，请核对字段与数据类型。');
   if(code==='EmptyInput')throw Error('至少需要一条记录。');
   throw Error((response.detail||[response.error]).join(' / '));
 }
 return response;
}
function uiMetric(parent,name,value,bad=false) {
 const el=add(parent,'',name+' ');
 add(el,bad?'neg':'',value,'b');
}
function parseRanges(input,size,labelled=true){
 const rows=[];
 for(const [i,raw] of input.value.split('\n').entries()){
    const str=raw.trim();
    if(!str)continue;
    const m=str.match(/^(\d+)\s+(\d+)(?:\s+(.+))?$/u);
    if(!m||+m[1]>=+m[2]||+m[2]>size||(!labelled&&m[3]))throw Error('第'+(i+1)+'行区间无效，须满足 0 ≤ 起点 < 终点 ≤ '+size+'。');
    const item={start:+m[1],stop:+m[2]};
    if(labelled)item.label=m[3]||'证据';
    rows.push(item);
 }
 return rows;
}
function lab(id,reset,render){
 let report=null;
 const output=$(id+'Output'),warning=$(id+'Error');
 const update=()=>{
   report=null;output.replaceChildren();warning.textContent='';
   try{report=render(output)}catch(e){warning.textContent=e.message;output.replaceChildren()}
   if(mode===id){$('save').disabled=!report;$('status').textContent=''}
 };
 const dirty=()=>{
   report=null;output.replaceChildren();warning.textContent='内容已改变，请重新计算。';
   if(mode===id){$('save').disabled=true;$('status').textContent=''}
 };
 $(id+'Run').onclick=update;
 $(id).querySelectorAll('input:not([type=file]),textarea,select').forEach(el=>el.addEventListener('input',dirty));
 labs[id]={reset:()=>{reset();update()},report:()=>report,dirty,update};
 labs[id].reset();
 return labs[id];
}
const bandText=r=>'['+r.start+', '+r.stop+')';

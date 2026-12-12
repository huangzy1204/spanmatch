{
 const field=$('pairs'),cut=$('cut'),interval=$('resample');
 const item=(start,stop,label='地点')=>({start,stop,label});
 const data=(id,gold,a,b)=>({id,size:20,gold,a,b});
 const x=item(0,4),y=item(6,8,'人物'),z=item(11,14,'机构');
 const initial=[
   data('样本01',[x,y],[x],[x,y]),data('样本02',[x],[x],[item(0,3)]),
   data('样本03',[x,y,z],[y],[x]),data('样本04',[y],[y,y],[y]),
   data('样本05',[z],[],[z]),data('样本06',[x,z],[x,z],[x,z])
 ];
 const encode=rows=>rows.map(s=>JSON.stringify(s)).join('\n');
 function reset(){field.value=encode(initial);cut.value='100';interval.checked=true}
 function read(){
   const text=field.value.trim();
   if(!text)throw Error('请填入至少一个样本。');
   if(text.length>3000000)throw Error('输入超过页面上限，请用批量工具。');
   let rows;
   try{
     const obj=JSON.parse(text);
     rows=Array.isArray(obj)?obj:obj.samples!==undefined?obj.samples:[obj];
   }catch{
     rows=text.split('\n').flatMap((s,i)=>{
       if(!s.trim())return [];
       try{return [JSON.parse(s)]}catch{throw Error('第'+(i+1)+'行无法解析为JSON。')}
     });
   }
   if(!Array.isArray(rows)||!rows.length||rows.length>2000)throw Error('页面一次比较1至2000条样本。');
   let spans=0,work=0;
   for(let k=0;k<rows.length;k++){
     const d=rows[k];
     if(!d||typeof d.id!=='string'||!Number.isSafeInteger(d.size)||![d.gold,d.a,d.b].every(Array.isArray))
       throw Error('第'+(k+1)+'条需要id、size、gold、a和b。');
     spans+=d.gold.length+d.a.length+d.b.length;
     work+=d.gold.length*(d.a.length+d.b.length);
     if(spans>50000 || (Number(cut.value)!==100 && (work>800000||Math.max(d.a.length,d.b.length,d.gold.length)>220)))
        throw Error('当前样本的配对规模超出页面限制，请分批或用命令行。');
   }
   return rows;
 }
 function signed(value){
    if(value===0)return '0';
    const mag=Math.abs(value*100);
    return (value<0?'−':'+')+(mag<0.01?mag.toExponential(1):Number(mag.toFixed(2)));
 }
 function render(out){
   if(!cut.value||!cut.validity.valid)throw Error('门槛须是0到100之间的整数。');
   const samples=read();
   const bootstrap=samples.length>1 && interval.checked;
   const data=runReview({mode:'compare',threshold_bps:Number(cut.value)*100,bootstrap,samples});
   const r=data.report,m=add(out,'measure','','div');
   uiMetric(m,'A · F1',frac(r.micro.a.f1));uiMetric(m,'B · F1',frac(r.micro.b.f1));
   uiMetric(m,'变化（百分点）',signed(r.micro.delta_f1),r.micro.delta_f1<0);
   if(data.interval){
     const d=data.interval;
     add(out,'callout','按文档配对重采样 '+d.draws+' 次，F1差值的95%百分位区间为 ['+signed(d.low)+', '+signed(d.high)+'] 个百分点。共 '+d.samples+' 条文档。样本少或同源时，此范围仅供参考。','p');
   }else if(interval.checked)add(out,'callout','只有一个样本，已跳过重采样。','p');
   const tools=add(out,'row pairfilter','','div');
   const names=['全部 '+r.documents.length,'退步 '+r.regressed,'进步 '+r.improved,'持平 '+r.unchanged,'持平但命中项变化'];
   const selector=add(tools,'','','select');selector.setAttribute('aria-label','筛选对比结果');
   names.forEach((title,i)=>selector.add(new Option(title,i)));
   const k=add(tools,'maskkey','','div');for(const [c,label] of [['bar-a','A'],['bar-b','B']]){
      const s=add(k,'','');add(s,c,'','i');s.append(label+' 的F1');
   }
   const area=add(out,'','','div');
   const page=add(out,'row','','div');
   function paint(parent,id,change){
       const line=add(parent,'pairline','','div');
       add(line,'',id,'b');
       const bars=add(line,'duo','','div');
       for(const name of ['a','b']){
          const holder=add(bars,'','');
          const b=add(holder,'bar-'+name,'','i');b.style.width=change[name].f1*100+'%';
       }
       add(line,change.delta_f1<0?'neg':change.delta_f1>0?'pos':'',signed(change.delta_f1)+' pp','strong');
       add(parent,'','A '+frac(change.a.f1)+'　→　B '+frac(change.b.f1),'small');
   }
   function view(p=0){
     area.replaceChildren();page.replaceChildren();
     const selected=+selector.value;
     const included=[];
     r.documents.forEach((d,i)=>{
       const v=d.change.delta_f1;
       if([true,v<0,v>0,v===0,v===0&&(d.gained.length||d.lost.length)][selected])included.push(i)
     });
     if(!included.length)add(area,'callout','没有符合条件的样本。','p');
     const size=20;
     for(const i of included.slice(p*size,(p+1)*size)){
       const row=r.documents[i],src=samples[i],item=add(area,'pairsection','','section');
       paint(item,row.id,row.change);
       const summary=add(item,'change','','div');
       for(const [k,label,c] of [['gained','新命中','pos'],['lost','丢失','neg'],['both_missed','共同漏报','']]){
         add(summary,row[k].length?c:'',label+' '+row[k].length);
       }
       add(summary,'','多报 '+row.extra_a.length+' → '+row.extra_b.length);
       const entries=[['gained','新命中','gold'],['lost','丢失','gold'],['both_missed','共同漏报','gold'],['extra_a','A多报','a'],['extra_b','B多报','b']];
       if(entries.some(([k])=>row[k].length)){
         const details=add(item,'drill','','details');add(details,'','定位差异区间','summary');
         const block=add(details,'ranges','','div');
         details.ontoggle=()=>{
           if(!details.open||block.childNodes.length)return;
           for(const [key,title,side] of entries)if(row[key].length){
             const range=row[key].map(j=>{const s=src[side][j];return '#'+(j+1)+' '+s.label+' '+bandText(s)});
             add(block,'',title+'　'+range.join('，'),'div');
           }
         };
       }
     }
     if(included.length>size){
       const prev=add(page,'microbutton','上一页','button');prev.disabled=p===0;prev.onclick=()=>view(p-1);
       add(page,'',(p+1)+' / '+Math.ceil(included.length/size));
       const next=add(page,'microbutton','下一页','button');next.disabled=(p+1)*size>=included.length;next.onclick=()=>view(p+1);
     }
   }
   selector.onchange=()=>view();view();
   const cats=add(out,'','','details');
   add(cats,'','逐标签查看 · '+r.labels.length+' 类','summary');
   cats.ontoggle=()=>{
     if(!cats.open||cats.children.length>1)return;
     for(const s of r.labels)paint(add(cats,'pairsection','','div'),s.label,s.change);
   };
   add(out,'callout','pp表示百分点。每行原始区间从0开始，明细中的#1表示该数组的第一项。导出报告包含全部样本，筛选不影响导出。','p');
   return {mode:'compare',...data};
 }
 const state=lab('compare',reset,render);
 $('pairUpload').onclick=()=>$('pairFile').click();
 $('pairFile').onchange=async e=>{
   const f=e.target.files[0];if(!f)return;
   try{
     if(f.size>3000000)throw Error('页面只读3MB以内的本机文件。');
     field.value=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
     state.dirty();
   }catch(err){$('compareError').textContent=err.message}
   e.target.value='';
 };
 $('reverse').onclick=()=>{
   try{field.value=encode(read().map(d=>({...d,a:d.b,b:d.a})));state.update()}
   catch(err){$('compareError').textContent=err.message}
 };
}

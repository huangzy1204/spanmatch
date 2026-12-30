"""Optional offline UI smoke test. Build demo/index.html and install Playwright first."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
url=(Path(sys.argv[1]) if len(sys.argv)>1 else root/'demo/index.html').absolute().as_uri()
with sync_playwright() as pw:
 b=pw.chromium.launch(channel=os.environ.get("SPANMATCH_BROWSER"), headless=True)
 for key,w,h in [('main',1260,900),('mid',800,900),('mini',320,840),('mobile',390,844)]:
  p=b.new_page(viewport=dict(width=w,height=h),locale="zh-CN",offline=True)
  p.set_default_timeout(6500)
  errs=[]
  p.on('pageerror',lambda e:errs.append(str(e)))
  p.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
  p.goto(url,wait_until="networkidle")
  def l(name):return p.locator('#'+name)
  def mode(n):
    btn=p.locator('[data-mode='+n+']')
    if not btn.is_visible():l('menuToggle').click()
    btn.click()
  def export():
    with p.expect_download() as file:l('save').click()
    return json.loads(file.value.path().read_text())
  def check(n):
    print(key,n,p.evaluate('document.body.scrollWidth'))
    assert not errs and p.evaluate('document.body.scrollWidth')<=w
  assert not errs,errs
  check('spans')
  assert l('offline').is_hidden()
  assert l('tp').inner_text()=='2' and export()['threshold_bps']==4000
  l('threshold').fill('41')
  assert l('tp').inner_text()=='1' and export()['report']['micro']['fn']==1
  p.locator('#curve .breakpoints button').first.click()
  assert export()['threshold_bps']==4001 and l('tp').inner_text()=='1'
  l('pct').fill('40')
  l('pct').press('Enter')
  assert l('tp').inner_text()=='2' and l('threshold').input_value()=='40'
  p.locator('#result .rec').first.press('Enter')
  assert p.locator('#ruler .pill.active').count()==2
  p.locator('[data-case="1"]').click()
  assert l('fp').inner_text()=='1'
  p.locator('[data-case="2"]').click()
  assert l('fn').inner_text()=='1'
  l('edit').click()
  l('source').fill('甲🙂乙')
  l('gold').fill('1 4 图形')
  l('pred').fill('1 2 图形')
  p.locator('#form button[type=submit]').click()
  assert '无效' in l('err').inner_text()
  l('gold').fill('1 2 图形')
  p.locator('#form button[type=submit]').click()
  assert export()['report']['micro']['f1']==1
  l('reset').click()
  mode('evidence');check('evi')
  j=export()
  assert j['report']['counts']['tp']==2 and j['report']['counts']['fp']==3
  assert '北门' not in str(j)
  l('evidenceOutput').locator('button').nth(1).click()
  assert l('article').evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')=='北门关闭'
  l('articleFile').set_input_files({'name':'demo.txt','mimeType':'text/plain','buffer':('甲'*100000+'🙂南风').encode()})
  l('evidenceError').filter(has_text='原文已载入').wait_for()
  assert l('save').is_disabled()
  l('article').evaluate("e=>{e.focus();e.setSelectionRange(100000,100004)}")
  l('makeGold').click()
  assert l('targets').input_value()=='100000 100003'
  l('quotes').fill("🙂南风")
  l('evidenceRun').click()
  assert export()['report']['counts']['f1']==1
  l('evidenceOutput').locator('button').first.click()
  assert l('article').evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)')=='🙂南风'
  l('quotes').fill('<img src=x onerror=alert(1)>')
  l('evidenceRun').click()
  assert p.locator('#evidenceOutput img').count()==0
  l('reset').click()
  mode('redaction');check('mask')
  r=export()['report']
  assert r['missed']==[{'start':12,'stop':15},{'start':46,'stop':49}]
  assert r['counts']['fn']==6 and r['counts']['fp']==4
  p.locator('.gapgroup button').first.click()
  assert '[9, 18)' in l('redactionOutput').inner_text()
  p.get_by_text('显示全长',exact=True).click()
  l('domain').fill('2147483647')
  l('should').fill('1 2147483647');l('did').fill('1 2147483646')
  l('redactionRun').click()
  assert export()['report']['counts']['fn']==1
  assert '>99.9%' in l('redactionOutput').inner_text()
  l('domain').fill('3')
  l('redactionRun').click()
  assert '无效' in l('redactionError').inner_text() and l('save').is_disabled()
  l('domain').fill('0');l('should').fill('');l('did').fill('')
  l('redactionRun').click()
  assert export()['report']['counts']['fn']==0
  l('reset').click()
  mode('compare');check('pair')
  d=export()
  assert d['report']['improved']==3 and d['report']['regressed']==1 and d['report']['unchanged']==2 and d['interval']['draws']==1000
  p.get_by_label('排序').select_option('1')
  assert '样本02' in p.locator('.pairsection').first.inner_text()
  p.get_by_label('查找文档 ID', exact=True).filter(visible=True).fill('样本05')
  assert '样本05' in p.locator('.pairsection').first.inner_text() and p.locator('.pairsection').count()==1
  p.get_by_label('查找文档 ID', exact=True).filter(visible=True).fill('')
  p.get_by_label('筛选对比结果').select_option('4')
  s=p.locator('#compareOutput .pairsection')
  assert s.count()==1 and '样本03' in s.first.inner_text()
  p.locator('details.drill summary').first.click()
  p.locator('.ranges').filter(has_text='机构').wait_for()
  l('reverse').click()
  swapped=export()
  assert d['report']['micro']['delta_f1']==-swapped['report']['micro']['delta_f1']
  l('cut').fill('75');l('compareRun').click()
  assert export()['report']['improved']==0
  obj={'id':'<img src=x>','size':3,'gold':[],'a':[],'b':[]}
  if not l('pairs').is_visible():p.locator('#pairEditor summary').click()
  l('pairs').fill(json.dumps(obj))
  l('compareRun').click()
  assert '一个样本' in l('compareOutput').inner_text()
  assert p.locator('#compareOutput img').count()==0 and 'interval' not in export()
  l('pairs').fill(json.dumps([obj,obj]))
  l('compareRun').click()
  assert 'DuplicateId' in l('compareError').inner_text() and l('save').is_disabled()
  l('pairFile').set_input_files({'name':'example.json','mimeType':'application/json','buffer':json.dumps([dict(obj,id=str(i)) for i in range(21)]).encode()})
  l('compareError').filter(has_text='重新计算').wait_for()
  l('compareRun').click()
  assert s.count()==20
  p.get_by_text('下一页',exact=True).click()
  assert s.count()==1 and '20' in s.first.inner_text()
  l('reset').click()

  l('useCustom').click()
  assert l('save').is_disabled() and l('pairs').is_visible()
  # Never let the first JSON parser silently discard a duplicate property.
  bad='{"id":"d","size":1,"gold":[],"a":[],"b":[],"b":[]}'
  clean='{"id":"m","size":1,"gold":[],"a":[],"b":[]}'
  for payload,n in [
      (bad,1),('{"samples":[\n'+bad+']}',2),('\n'+clean+'\n\n'+bad,4),
      ('['+bad.replace('"b":[],"b"', r'"b":[],"\u0062"')+']',1),
      (clean.replace('"a":[]','"a":[{"start":0,"start":0,"stop":1,"label":"X"}]'),1)]:
    l('pairs').fill(payload)
    l('compareRun').click()
    assert '重复' in l('compareError').inner_text() and ('第 '+str(n)+' 行') in l('compareError').inner_text()
    assert l('save').is_disabled() and not l('compareOutput').inner_text()
    l('reverse').click()
    assert l('pairs').input_value()==payload and l('save').is_disabled()
  # Reordering identical predictions must leave the "hidden changes" filter empty.
  def rng(a,b):return dict(start=a,stop=b,label='L')
  row=dict(id='same',size=3,gold=[rng(1,2),rng(0,1),rng(2,3)],a=[rng(0,2),rng(1,3)])
  row['b']=row['a'][::-1]
  l('pairs').fill(json.dumps(dict(samples=[row])))
  l('cut').fill('50')
  l('compareRun').click()
  proof=export()['report']['documents'][0]
  assert proof['gained']==proof['lost']==[] and proof['change']['a']['f1']==0.8
  l('reset').click()
  mode('tags');check('entities')
  for scheme in ['BIO','BIOES','BILOU']:
    l('scheme').select_option(scheme)
    l('tagExample').click()
    d=export()
    assert d['report']['micro']['f1']==0.5 and '林' not in str(d)
    assert d['spans'][0]['gold'][1]==dict(start=3,stop=5,label='LOC')
    l('tagCut').fill('50')
    assert l('save').is_disabled()
    l('tagsRun').click()
    assert export()['report']['micro']['f1']==1
    l('tagsOutput').locator('button').nth(2).click()
    assert l('columns').evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)').endswith('O')
    assert l('columns').evaluate('e=>e.value.slice(e.selectionStart,e.selectionEnd)').startswith('广 ')
  l('columns').fill('O O\n\n某 O I-X')
  l('tagsRun').click()
  assert '第 3 行' in l('tagsError').inner_text() and l('save').is_disabled()
  l('scheme').select_option('BIO')
  l('tagFile').set_input_files({'name':'test.conll','mimeType':'text/plain','buffer':('词 B-ORG B-ORG\n\n'*21).encode()})
  l('tagsError').filter(has_text='已载入标注').wait_for()
  l('tagsRun').click()
  assert export()['report']['micro']['tp']==21
  l('tagsOutput').get_by_text('下一页',exact=True).click()
  assert '41 行' in l('tagsOutput').inner_text()
  l('columns').fill('O O')
  l('tagsRun').click()
  assert '没有标出实体' in l('tagsOutput').inner_text()
  l('reset').click()
  mode('spans')
  assert l('tp').inner_text()=='2' and not errs
  p.close()
 b.close()

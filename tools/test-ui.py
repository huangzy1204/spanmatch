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
  p.set_default_timeout(2800)
  errs=[]
  p.on('pageerror',lambda e:errs.append(str(e)))
  p.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
  p.goto(url,wait_until="networkidle")
  def l(name):return p.locator('#'+name)
  def mode(n):p.locator('[data-mode='+n+']').click()
  def export():
    with p.expect_download() as file:l('save').click()
    return json.loads(file.value.path().read_text())
  def check(n):
    print(key,n,p.evaluate('document.body.scrollWidth'))
    assert not errs and p.evaluate('document.body.scrollWidth')<=w
  assert not errs,errs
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
  # further modes
  mode('spans')
  assert l('tp').inner_text()=='2' and not errs
  p.close()
 b.close()

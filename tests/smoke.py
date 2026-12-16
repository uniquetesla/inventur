from playwright.sync_api import sync_playwright
import openpyxl
import tempfile, os, subprocess, time, urllib.request, shutil
from pathlib import Path

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
 server = subprocess.Popen(['node', 'server.js'], cwd=root, env={**os.environ,'DB':work+'/test.db','PORT':'3100'})
 try:
  for _ in range(50):
   time.sleep(.1)
   assert server.poll() is None
   try:
    urllib.request.urlopen('http://localhost:3100/items').close()
    break
   except OSError:
    pass

  b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox'])
  a=b.new_page()
  m=b.new_page(viewport={'width':390,'height':844})
  for p in (a,m):
   p.set_default_timeout(4000)
   p.on('pageerror',lambda e: print(e))
   response=p.goto('http://localhost:3100/?test=1')
   assert response.headers['cache-control']=='no-store'
   assert p.locator('script[src^="/app.js?v="], link[href^="/style.css?v="]').count()==2
   p.wait_for_selector('#live.ok')
   print(p.evaluate('[document.activeElement.id,document.body.scrollWidth]'))
   print(p.evaluate("typeof ZXingBrowser.BrowserMultiFormatReader"));p.screenshot(path=work+'/'+str(p.viewport_size['width'])+'.png')
  a.click('#upload')
  assert a.locator('.columns b').all_text_contents()==['Artikelnummer','Artikelname']
  with a.expect_download() as dl:a.click('#template')
  assert dl.value.suggested_filename=='Inventur-Artikelvorlage.xlsx'
  dl.value.save_as(work+'/template.xlsx')
  w=openpyxl.load_workbook(work+'/template.xlsx')
  assert list(w.active.values)==[('Artikelnummer','Artikelname')]
  for r in [['001','Test'],['002','Zwei'],['003','Drei'],['004','Vier']]: w.active.append(r)
  w.save(work+'/in.xlsx')
  a.set_input_files('#file',work+'/in.xlsx')
  a.click('#apply')
  m.wait_for_selector('td:text("Test")')
  a.wait_for_selector('#modal',state='hidden')
  a.keyboard.type('001')
  a.keyboard.press('Enter')
  a.fill('#qty','34')
  a.keyboard.press('Enter')
  m.wait_for_selector('td:text("34")')
  m.click('td:text("Test")')
  m.wait_for_selector('.repeat')
  m.click('#save')
  m.evaluate("""() => {
    window.redSeen = false;
    new MutationObserver(() => {
      if(document.querySelector('#modal.repeat')) window.redSeen = true;
    }).observe(document.querySelector('#modal'), {attributes:true});
  }""")
  extra=b.new_page()
  extra.goto('http://localhost:3100')
  extra.click('#guide')
  extra.wait_for_selector('#qty:visible')
  extra.close()
  a.fill('#scan','002')
  a.press('#scan','Enter')
  a.wait_for_selector('#qty:visible')
  m.click('#guide')
  m.wait_for_selector('#heading:text("Drei")')
  m.wait_for_selector('#qty:visible')
  a.keyboard.press('Escape')
  m.keyboard.press('Escape')
  m.click('#guide')
  m.wait_for_selector('#heading:text("Zwei")')
  a.click('#guide')
  a.wait_for_selector('#heading:text("Drei")')
  m.click('#pad button:text-is("0")')
  m.click('#save')
  m.wait_for_selector('#heading:text("Vier")')
  a.fill('#qty','9')
  a.keyboard.press('Enter')
  a.wait_for_selector('#loading:has-text("in Bearbeitung")')
  m.keyboard.press('Escape')
  a.wait_for_selector('#heading:text("Vier")')
  a.keyboard.press('Escape')
  m.click('#guide')
  m.wait_for_selector('#heading:text("Vier")')
  a.click('#guide')
  a.wait_for_selector('#loading:has-text("in Bearbeitung")')
  m.fill('#qty','12')
  m.keyboard.press('Enter')
  for p in (a,m):p.wait_for_selector('#ok')
  assert not m.evaluate("window.redSeen")
  a.click("#ok")
  a.wait_for_selector('#stats b:text("100")')
  with a.expect_download() as dl:a.click('#download')
  dl.value.save_as(work+'/out.xlsx')
  rows=list(openpyxl.load_workbook(work+'/out.xlsx').active.values)
  print(rows)
  assert rows==[('Artikelnummer','Artikelname','Menge'),('001','Test',34),('002','Zwei',0),('003','Drei',9),('004','Vier',12)]
  from reportlab.graphics.barcode.code128 import Code128
  c=Code128('001')
  c.validate()
  c.encode()
  bars=c.decompose()
  a.evaluate("""bars=>{
  navigator.mediaDevices.getUserMedia=async()=>{
  const canvas=document.createElement('canvas')
  canvas.width=640;canvas.height=480
  let ctx=canvas.getContext('2d')
  setInterval(()=>{
  ctx.fillStyle='white';ctx.fillRect(0,0,640,480)
  let x=100
  ctx.fillStyle='black'
  for(let letter of bars){
  const w=5*(letter.toLowerCase().charCodeAt(0)-96)
  if(letter===letter.toUpperCase())ctx.fillRect(x,140,w,200)
  x+=w
  }
  },80)
  return canvas.captureStream(10)
  }
  }""",bars)
  a.click('#camera')
  a.wait_for_selector('#modal.repeat')
  print('Code128',a.inner_text('#details'))
 finally:
  server.terminate()
  server.wait()

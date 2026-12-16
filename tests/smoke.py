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
   p.goto('http://localhost:3100')
   p.wait_for_selector('#live.ok')
   print(p.evaluate('[document.activeElement.id,document.body.scrollWidth]'))
   print(p.evaluate("typeof ZXingBrowser.BrowserMultiFormatReader"));p.screenshot(path=work+'/'+str(p.viewport_size['width'])+'.png')
  a.click('#upload')
  w=openpyxl.Workbook()
  for r in [['Barcode','Artikel','Lagerplatz','Menge'],['001','Test','Z1'],['002','Zwei','Z2']]: w.active.append(r)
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
  m.click('#guide')
  m.click('#pad button:text-is("0")')
  m.click('#save')
  m.wait_for_selector('#ok')
  a.wait_for_selector('#stats b:text("100")')
  with a.expect_download() as dl:a.click('#download')
  dl.value.save_as(work+'/out.xlsx')
  rows=list(openpyxl.load_workbook(work+'/out.xlsx').active.values)
  print(rows)
  assert rows[1][0]=='001' and rows[1][3]==34 and rows[2][3]==0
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

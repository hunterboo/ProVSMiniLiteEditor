# Simulation (Playwright, MIDI et API Electron simules) : lecture des 32 presets (PC + demande), liste, nom/ondes, persistance, diff des octets, reception du bulk 0x12.
import sys, pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
INIT = """
const HEAD=[0xF0,0,0x20,0x32,0,1,0x33];
const cs=d=>{let s=0;for(const x of d)s+=x;return (128-s%128)%128};
window.__ccb={}; window.__over={}; window.__pc=0; window.__tweak=0; window.__out=[]; window.__store=null;
const body=n=>{const b=new Array(64).fill(0);b[0]=n;b[1]=n+1;b[2]=n+2;b[3]=127-n;b[10]=window.__tweak;const q=window.__ccb;for(const k in window.__over)b[+k]=window.__over[k];if(q[71]!==undefined)b[20]=q[71];if(q[9]!==undefined)b[30]=q[9]>=85?2:(q[9]>=43?1:0);const nm=('PRESET '+n).padEnd(9).slice(0,9);for(let i=0;i<9;i++)b[55+i]=nm.charCodeAt(i);return b};
window.__body=body; window.__cs=cs;
const inp={id:'i',name:'Pro VS Mini',onmidimessage:null}; window.__inp=inp;
const out={id:'o',name:'Pro VS Mini',send:d=>{d=Array.from(d);window.__out.push(d);
  if(d[0]===0xC0)window.__pc=Math.min(d[1],31);
  else if(d[0]===0xB0)window.__ccb[d[1]]=d[2];
  else if(d[0]===0xF0&&d[7]===0&&d[8]===0){const dd=[...body(window.__pc),0];setTimeout(()=>inp.onmidimessage&&inp.onmidimessage({data:new Uint8Array([...HEAD,0x17,...dd,cs(dd),0xF7])}),5)}}};
const acc={inputs:new Map([['i',inp]]),outputs:new Map([['o',out]]),onstatechange:null};
navigator.requestMIDIAccess=async()=>acc;
window.api={readStore:async()=>window.__store?{ok:true,text:window.__store,path:'x'}:{ok:false},writeStore:async t=>{window.__store=t;return{ok:true,path:'x'}}};
"""
ok = True
def chk(n, c):
    global ok; ok &= bool(c); print('OK  ' if c else 'FAIL', n)
def pick(v):
    for s in pg.query_selector_all('div.sec.wide select'):
        if any(o.get_attribute('value') == v for o in s.query_selector_all('option')): s.select_option(v); return
    raise Exception('select ' + v)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.add_init_script('try{localStorage.setItem("provs.lang","fr")}catch(e){}'); pg.add_init_script(INIT); pg.goto((root / 'renderer' / 'index.html').as_uri()); pg.wait_for_timeout(300)
    chk('ports detectes', pg.eval_on_selector('#midiIn', 'e=>e.value') == 'i')
    pg.click('#btnRead'); pg.wait_for_function("document.querySelectorAll('#list li').length===32", timeout=20000)
    chk('32 presets listes', pg.eval_on_selector_all('#list li', 'l=>l.length') == 32)
    chk('nom du 1er', pg.inner_text('#list li:nth-child(1) span') == 'PRESET 0')
    chk('nom du 32e', pg.inner_text('#list li:nth-child(32) span') == 'PRESET 31')
    pg.click('#list li:nth-child(5)')
    chk('PC envoye au clic', pg.evaluate("window.__out.some(d=>d[0]===0xC0&&d[1]===4)"))
    chk('nom affiche', pg.inner_text('#pname') == 'PRESET 4' and 'Preset 5' in pg.inner_text('#pnum'))
    chk('edition par defaut', pg.is_visible('#nameEdit') and 'act' in pg.get_attribute('#tabEdit', 'class') and not pg.query_selector('#btnActive'))
    chk('ondes A-D (selects)', pg.eval_on_selector_all('select[data-b="0"],select[data-b="1"],select[data-b="2"],select[data-b="3"]', 'l=>l.map(e=>e.value).join()') == '4,5,6,123')
    pg.evaluate('window.__out.length=0')
    pg.eval_on_selector('input[type=range][data-b="12"]', "e=>{e.value=70;e.dispatchEvent(new Event('input'))}")
    chk('CC en direct : cutoff 70 -> CC74 = 90', pg.evaluate('window.__out.some(d=>d[0]===0xB0&&d[1]===74&&d[2]===90)'))
    pg.evaluate("()=>{const s=document.querySelectorAll('select[data-b=\"48\"]')[1];s.value='4';s.dispatchEvent(new Event('change'))}")
    chk('CC en direct : LFO2 S&H -> CC55 = 114', pg.evaluate('window.__out.some(d=>d[0]===0xB0&&d[1]===55&&d[2]===114)'))
    pg.fill('#nameEdit', 'ABC'); pg.wait_for_timeout(900); st = json.loads(pg.evaluate('window.__store')); q = st['presets']['5']
    chk('edition memorisee : octet 12, LFO2 (octet 48 = 64), nom, marque modifie', q['b'][12] == 70 and q['b'][48] == 64 and q['name'] == 'ABC      ' and q['b'][55] == 65 and st['edited'] == ['5'] and '5' in st['orig'])
    chk('marque modifie dans la liste', pg.eval_on_selector_all('#list li.mod', 'l=>l.length') == 1)
    with pg.expect_download() as dl: pg.click('#btnExportAll')
    chk('export 32 presets = 2058 octets', len(open(dl.value.path(), 'rb').read()) == 2058)
    with pg.expect_download() as dl: pg.click('#btnExport1')
    chk('export 1 preset = 75 octets', len(open(dl.value.path(), 'rb').read()) == 75)
    pg.evaluate('window.__out.length=0'); pg.click('#btnSendAll'); pg.wait_for_timeout(900); chk('envoi du preset complet (CC)', pg.evaluate('window.__out.filter(d=>d[0]===0xB0).length') == 27)
    pg.click('#btnRevert'); pg.wait_for_timeout(900); st = json.loads(pg.evaluate('window.__store'))
    chk('annulation : plus de modification', st['edited'] == [] and st['presets']['5']['b'][12] != 70 and st['presets']['5']['name'] == 'PRESET 4 ')
    pg.click('#tabDiag'); chk('onglet calibration', pg.is_visible('#btnActive'))
    pg.wait_for_timeout(900); st = json.loads(pg.evaluate('window.__store'))
    chk('persistance JSON', st['count'] == 32 and st['presets']['5']['name'] == 'PRESET 4 ' and len(st['presets']['5']['b']) == 64)
    pg.click('#btnActive'); pg.wait_for_timeout(300)
    pg.evaluate('window.__tweak=33'); pg.click('#btnActive'); pg.wait_for_timeout(300)
    chk('diff : octet 10 modifie', '#10: 00 → 21' in pg.inner_text('.diff') and pg.eval_on_selector_all('.hexgrid span.chg', 'l=>l.length') == 1)
    # calibration manuelle : octet 10 simule (potard min -> max, preset enregistre)
    pick('74'); pg.evaluate('window.__tweak=0'); pg.click('text=au minimum'); pg.wait_for_timeout(300)
    pg.evaluate('window.__tweak=50'); pg.click('text=au milieu'); pg.wait_for_timeout(300)
    pg.evaluate('window.__tweak=99'); pg.click('text=au maximum'); pg.wait_for_timeout(300)
    tx = pg.inner_text('table.cal >> nth=-1'); chk('calibration manuelle : octet #10, 0->0 50->50 99->99', '#10' in tx and '0\u21920' in tx and '50\u219250' in tx and '99\u219299' in tx); pg.wait_for_timeout(900)
    chk('calibration persistee (JSON)', '"manual": true' in pg.evaluate('window.__store') and '"74"' in pg.evaluate('window.__store'))
    # calibration par lot : 8 parametres simules aux octets 60.. (A puis B)
    lot = pg.evaluate('window.__lot()'); chk('lot : 8 parametres proposes', len(lot['ps']) == 8)
    pg.evaluate('([A])=>{const o={};A.forEach((v,i)=>o[40+i]=v);window.__over=o}', [lot['A']]); pg.click('#lotA'); pg.wait_for_timeout(300)
    pg.evaluate('([B])=>{const o={};B.forEach((v,i)=>o[40+i]=v);window.__over=o}', [lot['B']]); pg.click('#lotB'); pg.wait_for_timeout(300)
    tx = pg.inner_text('#panel')
    chk('lot : octets #40..#47 attribues', all(('#' + str(40 + i)) in tx for i in range(8)))
    pg.wait_for_timeout(900); chk('lot persiste (batch)', '"batch": true' in pg.evaluate('window.__store'))
    # parametres a choix : LFO2 wave simule sur l'octet 48 (bits 4-6), 5 options
    pick('55')
    for n, lab in enumerate(['Triangle', 'Square', 'Sawtooth', 'Ramp', 'S&H']):
        pg.evaluate('n=>{window.__over={48:n*16}}', n); pg.click('text=Lire : ' + lab); pg.wait_for_timeout(250)
    ptx = pg.inner_text('#panel'); chk('options : octet #48 masque 0x70', '#48 0x70' in ptx and 'Ramp=48' in ptx)
    pg.wait_for_timeout(900); chk('options persistees (choice)', '"choice": true' in pg.evaluate('window.__store'))
    pg.evaluate('window.__over={}')
    # reception d'un bulk 0x12
    pg.evaluate("""()=>{const d=[];for(let i=0;i<32;i++){const b=window.__body(i);b[55]=0x5A;d.push(...b)}
      window.__inp.onmidimessage({data:new Uint8Array([0xF0,0,0x20,0x32,0,1,0x33,0x12,...d,window.__cs(d),0xF7])})}""")
    pg.wait_for_timeout(200)
    chk('bulk recu : noms mis a jour', pg.inner_text('#list li:nth-child(3) span').startswith('ZRESET'))
    pg.click('#langToggle'); chk('bascule EN', 'Read the 32' in pg.inner_text('#btnRead'))
    chk('aucune erreur JS', not errs); print(errs)
    b.close()
print('TOUT OK' if ok else 'ECHEC'); sys.exit(0 if ok else 1)

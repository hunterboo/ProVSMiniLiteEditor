'use strict';
const APP_VERSION = '0.2.0';
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const { PVS } = window;

// ---------------------------------------------------------------- donnees
// store.presets[n] (n = 1..32 = Program Change n-1) = { name, b:[64 octets] }
const store = { presets: {}, imported: null, calib: {} };
let sel = 1, filter = '', midi = { inp: null, out: null }, pending = null, reading = false, lastRead = null, diffText = '';
const chan = () => +$('#midiCh').value - 1;
const count = () => Object.keys(store.presets).length;

function storeJson() {
  const presets = {}; for (const [n, p] of Object.entries(store.presets)) presets[n] = { name: p.name, b: p.b };
  return JSON.stringify({ version: 1, device: 'Behringer Pro VS Mini', imported: store.imported, count: count(), calib: store.calib, presets }, null, 1);
}
function loadStoreJson(text) {
  const j = JSON.parse(text); store.presets = {}; store.imported = j.imported || null; store.calib = j.calib || {};
  for (const [n, p] of Object.entries(j.presets || {})) if (Array.isArray(p.b) && p.b.length === PVS.PRESET_LEN) store.presets[n] = { name: p.name, b: p.b.slice() };
  return count();
}
async function persist() {
  const M = I18N.M();
  if (!window.api) { $('#storeState').textContent = M.browser; return; }
  const r = await window.api.writeStore(storeJson());
  $('#storeState').textContent = r.ok ? M.storeState(count(), r.path) : M.saveFail(r.error);
}
let saveTimer = null; const persistSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 600); };
function setPresets(list, startAt) { list.forEach((p, i) => { store.presets[startAt + i] = PVS.clone(p); }); store.imported = new Date().toISOString(); persistSoon(); }

// ---------------------------------------------------------------- MIDI
function sendBytes(b, label) {
  if (!midi.out) return false;
  midi.out.send(b); if (label) $('#lastOut').textContent = I18N.M().lastOut(label); return true;
}
const sendPC = n => sendBytes([0xC0 | chan(), n - 1], 'Program Change ' + n);
const sendRequest = () => sendBytes(PVS.REQUEST_CURRENT, 'SysEx ' + PVS.REQUEST_CURRENT.map(PVS.hex).join(' '));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitProg = ms => new Promise(res => { const t = setTimeout(() => { pending = null; res(null); }, ms); pending = m => { clearTimeout(t); pending = null; res(m); }; });

function onMidi(ev) {
  const d = ev.data, M = I18N.M();
  if (d[0] === 0xF0) {
    const m = PVS.parse(d); if (!m) return;
    $('#lastIn').textContent = M.lastIn(M.sysexIn(m.kind, m.ok));
    if (m.kind === 'prog') { if (pending) pending(m); }
    else if (m.ok) { setPresets(m.presets, 1); buildList(); render(); $('#storeState').textContent = M.imported(32); }
    return;
  }
  if ((d[0] & 0xF0) === 0xC0 && (d[0] & 0x0F) === chan()) {
    const n = d[1] + 1; $('#lastIn').textContent = M.lastIn('Program Change ' + n);
    if (n >= 1 && n <= PVS.COUNT && store.presets[n]) { sel = n; render(); buildList(); }
  }
}
function bindPorts() {
  const a = bindPorts.access; if (!a) return;
  if (midi.inp) midi.inp.onmidimessage = null;
  midi.inp = a.inputs.get($('#midiIn').value) || null; midi.out = a.outputs.get($('#midiOut').value) || null;
  if (midi.inp) midi.inp.onmidimessage = onMidi;
  try { localStorage.setItem('provs.in', $('#midiIn').value); localStorage.setItem('provs.out', $('#midiOut').value); localStorage.setItem('provs.ch', $('#midiCh').value); } catch (e) {}
  render();
}
async function initMidi() {
  const M = I18N.M(), st = $('#midiState');
  if (!navigator.requestMIDIAccess) { st.textContent = M.midiNone; return; }
  try {
    const a = await navigator.requestMIDIAccess({ sysex: true }); bindPorts.access = a;
    const fill = (selEl, ports, key) => {
      selEl.textContent = ''; selEl.append(new Option('—', ''));
      let saved = ''; try { saved = localStorage.getItem(key) || ''; } catch (e) {}
      for (const p of ports.values()) selEl.append(new Option(p.name, p.id));
      const hit = [...ports.values()].find(p => p.id === saved) || [...ports.values()].find(p => /pro.?vs/i.test(p.name));
      if (hit) selEl.value = hit.id;
    };
    const refill = () => { fill($('#midiIn'), a.inputs, 'provs.in'); fill($('#midiOut'), a.outputs, 'provs.out'); st.textContent = M.midiOk(a.inputs.size, a.outputs.size); bindPorts(); };
    a.onstatechange = refill; refill();
  } catch (e) { st.textContent = M.midiDenied + e.message; }
}

// ---------------------------------------------------------------- lecture des 32 presets (Program Change + demande du preset actif)
async function readAll() {
  const M = I18N.M(), st = $('#storeState'), btn = $('#btnRead');
  if (reading) { reading = false; return; }
  if (!midi.out || !midi.inp) { st.textContent = M.readNoOut; return; }
  reading = true; btn.textContent = M.btnReadStop; let bad = 0, ok = 0; const got = {};
  for (let n = 1; n <= PVS.COUNT && reading; n++) {
    st.textContent = M.reading(n, PVS.COUNT);
    sendPC(n); await sleep(80);
    let m = null;
    for (let t = 0; t < 2 && !m; t++) { const w = waitProg(600); sendRequest(); const r = await w; if (r && r.ok) m = r; }
    if (m) { got[n] = m.presets[0]; ok++; } else bad++;
  }
  const done = reading; reading = false; btn.textContent = M.btnRead;
  for (const [n, p] of Object.entries(got)) store.presets[n] = PVS.clone(p);
  if (ok) { store.imported = new Date().toISOString(); persistSoon(); }
  st.textContent = done ? M.readDone(ok, bad) : M.readCancel;
  if (!store.presets[sel]) sel = +Object.keys(store.presets)[0] || 1;
  buildList(); render();
}
// Relit le preset actif et affiche les octets modifies depuis la lecture precedente (aide au decodage)
async function readActive() {
  const M = I18N.M(); if (!midi.out || !midi.inp) { diffText = M.readNoOut; render(); return; }
  const w = waitProg(800); sendRequest(); const r = await w;
  if (!r || !r.ok) { diffText = M.noReply; render(); return; }
  const cur = r.presets[0].b;
  if (lastRead) {
    const ch = []; cur.forEach((v, i) => { if (v !== lastRead[i]) ch.push(`#${i}: ${PVS.hex(lastRead[i])} → ${PVS.hex(v)}  (${lastRead[i]} → ${v})`); });
    diffText = ch.length ? M.diffTitle(ch.length) + '\n' + ch.join('\n') : M.diffNone;
    lastChanged = new Set(cur.map((v, i) => v !== lastRead[i] ? i : -1).filter(i => i >= 0));
  } else { diffText = M.diffNone; lastChanged = new Set(); }
  lastRead = cur.slice(); lastBytes = cur.slice(); render();
}
let lastChanged = new Set(), lastBytes = null;


// ---------------------------------------------------------------- calibration des CC (quel octet du preset suit quel CC)
// Table CC du Pro VS Mini (midi.guide) : [cc, nom, valeur max, valeurs de test]
const T127 = [0, 32, 64, 96, 127], T99 = [0, 25, 50, 75, 99];
const CC_LIST = [[1, 'Modulation', 127], [5, 'Portamento', 127], [9, 'FX engine', 127, [0, 42, 43, 84, 85, 127]], [24, 'Wave A', 127], [25, 'Wave B', 127], [26, 'Wave C', 127], [27, 'Wave D', 127],
  [28, 'LFO2 amount', 99], [47, 'Filt env amt', 127], [54, 'LFO1 wave', 127, [0, 20, 43, 64, 85, 127]], [55, 'LFO2 wave', 127, [0, 20, 43, 64, 85, 127]], [56, 'LFO1 dest', 127, [0, 43, 85, 127]],
  [70, 'LFO1 amount', 99], [71, 'Filt reso', 99], [72, 'LFO1 rate', 99], [73, 'LFO2 rate', 99], [74, 'Filt cutoff', 99],
  [81, 'Amp A', 99], [82, 'Amp D', 99], [83, 'Amp S', 99], [84, 'Amp R', 99], [85, 'Filt A', 99], [86, 'Filt D', 99], [87, 'Filt S', 99], [88, 'Filt R', 99],
  [91, 'FX depth', 99], [92, 'FX rate', 99], [111, 'Fine A', 99], [112, 'Fine B', 99], [113, 'Fine C', 99], [114, 'Fine D', 99], [115, 'Coarse A', 99], [116, 'Coarse B', 99], [117, 'Coarse C', 99], [118, 'Coarse D', 99]];
const sendCC = (cc, v) => sendBytes([0xB0 | chan(), cc, v]);
async function readBytes() { const w = waitProg(900); sendRequest(); const r = await w; return r && r.ok ? r.presets[0].b.slice() : null; }
// envoie le CC a plusieurs valeurs, relit le preset actif a chaque fois, garde les octets qui ont varie : { cc, pts:[{v, d:{octet:valeur}}], bytes:[...] }
async function probeCC(def) {
  const [cc, name, max, vals] = def, tv = vals || (max === 99 ? T99 : T127), snaps = [];
  for (const v of tv) { sendCC(cc, v); await sleep(180); const b = await readBytes(); if (!b) return { cc, name, error: true }; snaps.push({ v, b }); }
  const idx = []; for (let i = 0; i < PVS.NAME_AT; i++) if (snaps.some(s => s.b[i] !== snaps[0].b[i])) idx.push(i);
  return { cc, name, max, bytes: idx, pts: snaps.map(s => ({ v: s.v, d: Object.fromEntries(idx.map(i => [i, s.b[i]])) })) };
}
let calBusy = false, calStatus = '';
async function runCal(list) {
  const M = I18N.M(); if (calBusy) return; if (!midi.out || !midi.inp) { calStatus = M.readNoOut; render(); return; }
  calBusy = true; sendPC(sel); await sleep(400);
  for (let i = 0; i < list.length; i++) {
    calStatus = M.calRun(i + 1, list.length, list[i][0], list[i][1]); render();
    const r = await probeCC(list[i]); store.calib[list[i][0]] = r; persistSoon();
    if (r.error) { calStatus = M.noReply; break; }
  }
  sendPC(sel); calBusy = false; if (!/^!/.test(calStatus) && !calStatus.startsWith(M.noReply)) calStatus = M.calDone; render();
}

// ---------------------------------------------------------------- fichier .syx
async function importFile(file) {
  const M = I18N.M(), bytes = new Uint8Array(await file.arrayBuffer()), msgs = PVS.split(bytes).map(PVS.parse).filter(Boolean);
  if (!msgs.length) { $('#storeState').textContent = M.importNone; return; }
  if (count() && !confirm(M.importConfirm)) return;
  const bulk = msgs.find(m => m.kind === 'bulk');
  if (bulk) setPresets(bulk.presets, 1); else { store.presets = {}; msgs.forEach((m, i) => setPresets(m.presets, i + 1)); }
  $('#storeState').textContent = M.imported(count()) + (msgs.every(m => m.ok) ? '' : M.badSum);
  sel = 1; buildList(); render();
}

// ---------------------------------------------------------------- affichage
function render() {
  const M = I18N.M(), panel = $('#panel'); panel.innerHTML = '';
  const p = store.presets[sel];
  $('#pname').textContent = p ? p.name.trimEnd() : ''; $('#pnum').textContent = p ? M.patchNo(sel) : '';
  $('#btnSendPC').disabled = !midi.out;
  if (!p) panel.appendChild(el('div', 'hint', M.empty));
  else {
    const w = el('div', 'sec'); w.appendChild(el('h3', '', M.waves));
    'ABCD'.split('').forEach((l, i) => { const v = p.b[i], r = el('div', 'wave'); r.appendChild(el('div', 'n', M.wave + ' ' + l)); const bar = el('div', 'bar'); bar.appendChild(el('i')); bar.firstChild.style.width = (v / 127 * 100) + '%'; r.appendChild(bar); r.appendChild(el('div', 'v', String(v))); w.appendChild(r); });
    panel.appendChild(w);
    const raw = el('div', 'sec wide'); raw.appendChild(el('h3', '', M.raw)); raw.appendChild(el('div', 'hint', M.rawHint));
    const g = el('div', 'hexgrid'); p.b.forEach((v, i) => { const s = el('span', i < 4 ? 'k' : (i >= PVS.NAME_AT ? 'nm' : ''), PVS.hex(v)); s.title = '#' + i; g.appendChild(s); });
    raw.appendChild(g); panel.appendChild(raw);
  }
  const dg = el('div', 'sec wide'); dg.appendChild(el('h3', '', M.diag)); dg.appendChild(el('div', 'hint', M.diagHint));
  const b = el('button', 'blue', M.btnActive); b.id = 'btnActive'; b.disabled = !midi.out || !midi.inp; b.onclick = readActive; dg.appendChild(b);
  if (lastBytes) { const g = el('div', 'hexgrid'); lastBytes.forEach((v, i) => { const s = el('span', lastChanged.has(i) ? 'chg' : '', PVS.hex(v)); s.title = '#' + i; g.appendChild(s); }); dg.appendChild(g); }
  if (diffText) dg.appendChild(el('div', 'diff', diffText)); panel.appendChild(dg);
  const cs = el('div', 'sec wide'); cs.appendChild(el('h3', '', M.calTitle)); cs.appendChild(el('div', 'hint', M.calHint));
  const bc = el('button', 'blue', M.btnCal); bc.disabled = calBusy || !midi.out || !midi.inp; bc.onclick = () => runCal(CC_LIST); cs.appendChild(bc);
  const sl = el('select'); CC_LIST.forEach(d => sl.append(new Option('CC ' + d[0] + ' - ' + d[1], d[0]))); cs.appendChild(sl);
  const b1 = el('button', 'ghost', M.btnProbe); b1.disabled = bc.disabled; b1.onclick = () => runCal([CC_LIST.find(d => d[0] === +sl.value)]); cs.appendChild(b1);
  if (calStatus) cs.appendChild(el('div', 'hint', calStatus));
  const tb = el('table', 'cal'); CC_LIST.forEach(d => { const r = store.calib[d[0]]; if (!r) return; const tr = el('tr'); tr.appendChild(el('td', '', 'CC ' + d[0])); tr.appendChild(el('td', '', d[1])); tr.appendChild(el('td', '', r.error ? '—' : (r.bytes.length ? r.bytes.map(i => '#' + i).join(' ') : M.calNone))); tr.appendChild(el('td', 'mono', r.error ? '' : r.pts.map(p => p.v + '\u2192' + r.bytes.map(i => p.d[i]).join('/')).join('  '))); tb.appendChild(tr); });
  cs.appendChild(tb); panel.appendChild(cs);
  $('#foot').textContent = 'ProVS Mini Editor Lite v' + APP_VERSION;
}
function buildList() {
  const ul = $('#list'); ul.innerHTML = ''; const f = filter.toLowerCase();
  for (let n = 1; n <= PVS.COUNT; n++) {
    const p = store.presets[n]; if (!p) continue;
    if (f && !(p.name.toLowerCase().includes(f) || String(n) === f)) continue;
    const li = el('li', n === sel ? 'sel' : ''); li.appendChild(el('b', '', String(n))); li.appendChild(el('span', '', p.name.trimEnd()));
    li.onclick = () => { sel = n; if ($('#follow').checked && midi.out) sendPC(n); render(); buildList(); };
    ul.appendChild(li);
  }
}
function wire() {
  $('#btnRead').onclick = readAll; $('#btnImport').onclick = () => $('#filePick').click();
  $('#filePick').onchange = e => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; };
  $('#btnSendPC').onclick = () => sendPC(sel);
  $('#search').oninput = e => { filter = e.target.value; buildList(); };
  $('#midiIn').onchange = $('#midiOut').onchange = $('#midiCh').onchange = bindPorts;
  $('#langToggle').onclick = () => I18N.setLang(I18N.lang() === 'fr' ? 'en' : 'fr');
  const ch = $('#midiCh'); for (let i = 1; i <= 16; i++) ch.append(new Option(String(i), String(i)));
  try { ch.value = localStorage.getItem('provs.ch') || '1'; } catch (e) {}
}
async function init() {
  I18N.onChange(() => { I18N.apply(); $('#langToggle').textContent = I18N.lang() === 'fr' ? 'EN' : 'FR'; if (!reading) $('#btnRead').textContent = I18N.M().btnRead; render(); });
  wire(); I18N.apply(); $('#langToggle').textContent = I18N.lang() === 'fr' ? 'EN' : 'FR';
  if (window.api) { const r = await window.api.readStore(); if (r.ok) { try { const n = loadStoreJson(r.text); $('#storeState').textContent = I18N.M().storeState(n, r.path); } catch (e) { $('#storeState').textContent = I18N.M().saveFail(e.message); } } }
  const first = Object.keys(store.presets).map(Number).sort((a, b) => a - b)[0]; if (first) sel = first;
  buildList(); render(); initMidi();
}
init();

'use strict';
const APP_VERSION = '0.8.0';
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const { PVS } = window;

// ---------------------------------------------------------------- donnees
// store.presets[n] (n = 1..32 = Program Change n-1) = { name, b:[64 octets] }
const CHOICE_CC = [9, 54, 55, 110];
const store = { presets: {}, imported: null, calib: {}, edited: {}, orig: {} };
let view = 'edit';
const FREQ_BYTE = { 111: [115, 4], 112: [116, 6], 113: [117, 8], 114: [118, 10] };
let sel = 1, filter = '', midi = { inp: null, out: null }, pending = null, reading = false, lastRead = null, diffText = '';
const chan = () => +$('#midiCh').value - 1;
const count = () => Object.keys(store.presets).length;

function storeJson() {
  const presets = {}; for (const [n, p] of Object.entries(store.presets)) presets[n] = { name: p.name, b: p.b };
  return JSON.stringify({ version: 1, device: 'Behringer Pro VS Mini', imported: store.imported, count: count(), calib: store.calib, edited: Object.keys(store.edited), orig: store.orig, presets }, null, 1);
}
function loadStoreJson(text) {
  const j = JSON.parse(text); store.presets = {}; store.edited = {}; store.orig = {}; (j.edited || []).forEach(k => { store.edited[k] = true; }); for (const [k, v] of Object.entries(j.orig || {})) if (Array.isArray(v.b)) store.orig[k] = { name: v.name, b: v.b.slice() }; store.imported = j.imported || null; store.calib = {}; for (const [k, v] of Object.entries(j.calib || {})) { if (v && v.manual && FREQ_BYTE[k] && v.bytes.includes(FREQ_BYTE[k][1])) { const [cc2, by] = FREQ_BYTE[k]; store.calib[cc2] = { cc: cc2, name: 'Freq ' + 'ABCD'[cc2 - 115] + ' (demi-tons)', max: 24, manual: true, bytes: [by], pts: v.pts.map(p => ({ v: p.v === 99 ? 24 : p.v, d: { [by]: p.d[by] } })) }; }
    else if (v && v.manual && !FREQ_BYTE[k] && (v.choice || !CHOICE_CC.includes(+k)) && ![115, 116, 117, 118].includes(+k)) store.calib[k] = v; }
  for (const [n, p] of Object.entries(j.presets || {})) if (Array.isArray(p.b) && p.b.length === PVS.PRESET_LEN) store.presets[n] = { name: p.name, b: p.b.slice() };
  // enveloppes : octets #14-17 = enveloppe de FILTRE (CC 85-88), #18-21 = enveloppe d'AMPLI (CC 81-84) ; les anciennes mesures avaient les deux enveloppes inversees -> reclassees par octet
  const ENV_CC = { 14: 85, 15: 86, 16: 87, 17: 88, 18: 81, 19: 82, 20: 83, 21: 84 }, ENV_NAME = { 85: 'Filt A', 86: 'Filt D', 87: 'Filt S', 88: 'Filt R', 81: 'Amp A', 82: 'Amp D', 83: 'Amp S', 84: 'Amp R' }, moved = {};
  for (const [k, c] of Object.entries(store.calib)) if (+k >= 81 && +k <= 88 && !c.choice && c.bytes.length === 1 && ENV_CC[c.bytes[0]]) { const n = ENV_CC[c.bytes[0]]; moved[n] = Object.assign({}, c, { cc: n, name: ENV_NAME[n] }); delete store.calib[k]; }
  Object.assign(store.calib, moved);
  // parametres sans octet dans le preset (portamento CC 5...) : mesure sans effet, ecartee
  for (const [k, c] of Object.entries(store.calib)) if (!c.choice && !c.bytes.length) delete store.calib[k];
  // octet parasite (potard touche par megarde) : un octet deja attribue a un autre parametre est retire des mesures a plusieurs octets
  const owned = new Set(); Object.values(store.calib).forEach(c => { if (!c.choice && c.bytes.length === 1) owned.add(c.bytes[0]); });
  for (const c of Object.values(store.calib)) if (!c.choice && c.bytes.length > 1) { const keep = c.bytes.filter(i => !owned.has(i)); if (keep.length >= 1 && keep.length < c.bytes.length) { c.bytes = keep; c.pts.forEach(p => { p.d = Object.fromEntries(keep.map(i => [i, p.d[i]])); }); } }
  // mesure incoherente (valeurs a l'envers : l'octet baisse quand le potard monte) : ecartee, a refaire
  for (const [k, c] of Object.entries(store.calib)) if (!c.choice && c.pts.length >= 2 && c.bytes.length === 1 && c.pts[c.pts.length - 1].d[c.bytes[0]] < c.pts[0].d[c.bytes[0]]) delete store.calib[k];
  return count();
}
async function persist() {
  const M = I18N.M();
  if (!window.api) { $('#storeState').textContent = M.browser; return; }
  const r = await window.api.writeStore(storeJson());
  $('#storeState').textContent = r.ok ? M.storeState(count(), r.path) : M.saveFail(r.error);
}
let saveTimer = null; const persistSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 600); };
function setPresets(list, startAt) { list.forEach((p, i) => { store.presets[startAt + i] = PVS.clone(p); delete store.edited[startAt + i]; delete store.orig[startAt + i]; }); store.imported = new Date().toISOString(); persistSoon(); }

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


// ---------------------------------------------------------------- calibration manuelle (la lecture « preset actif » ne renvoie que le preset ENREGISTRE)
// Table CC du Pro VS Mini (midi.guide) : [cc, nom, valeur max]. Ondes A-D (octets 0-3) deja connues : non incluses.
const CC_LIST = [[28, 'LFO2 amount', 99], [47, 'Filt env amt', 127],
  [70, 'LFO1 amount', 99], [71, 'Filt reso', 99], [72, 'LFO1 rate', 99], [73, 'LFO2 rate', 99], [74, 'Filt cutoff', 99],
  [81, 'Amp A', 99], [82, 'Amp D', 99], [83, 'Amp S', 99], [84, 'Amp R', 99], [85, 'Filt A', 99], [86, 'Filt D', 99], [87, 'Filt S', 99], [88, 'Filt R', 99],
  [91, 'FX depth', 99], [92, 'FX rate', 99], [111, 'Fine A', 99, 1], [112, 'Fine B', 99, 1], [113, 'Fine C', 99, 1], [114, 'Fine D', 99, 1], [115, 'Freq A (demi-tons)', 24, 1], [116, 'Freq B (demi-tons)', 24, 1], [117, 'Freq C (demi-tons)', 24, 1], [118, 'Freq D (demi-tons)', 24, 1]];
async function readBytes() { const w = waitProg(900); sendRequest(); const r = await w; return r && r.ok ? r.presets[0].b.slice() : null; }
let wiz = { cc: 74, reads: {}, msg: '' };
async function wizRead(kind) {
  const M = I18N.M(); if (!midi.out || !midi.inp) { wiz.msg = M.readNoOut; render(); return; }
  const b = await readBytes(); if (!b) { wiz.msg = M.noReply; render(); return; }
  wiz.reads[kind] = b; wiz.msg = ''; wizFinish(); render();
}
// compare les lectures (minimum / milieu / maximum) : les octets qui different = ceux que le parametre controle
function wizFinish() {
  const d = CC_LIST.find(x => x[0] === wiz.cc), r = wiz.reads; if (!r.min || !r.max) return;
  const nom = { min: 0, mid: Math.round(d[2] / 2), max: d[2] }, keys = ['min', 'mid', 'max'].filter(k => r[k]), idx = [];
  for (let i = 0; i < PVS.NAME_AT; i++) if (keys.some(k => r[k][i] !== r.min[i])) idx.push(i);
  store.calib[wiz.cc] = { cc: wiz.cc, name: d[1], max: d[2], manual: true, bytes: idx, pts: keys.map(k => ({ v: nom[k], d: Object.fromEntries(idx.map(i => [i, r[k][i]])) })) };
  persistSoon();
}


// ---------------------------------------------------------------- calibration par lot : plusieurs parametres 0-99 regles a des valeurs DIFFERENTES, une seule sauvegarde + lecture
// Deux lots de valeurs (A puis B) : un octet est attribue a un parametre s'il vaut A(p) dans la lecture A ET B(p) dans la lecture B.
const BATCH_SIZE = 8, VALS_A = [11, 22, 33, 44, 55, 66, 77, 88], VALS_B = [91, 82, 73, 64, 57, 46, 35, 24];
const lotParams = () => CC_LIST.filter(d => d[2] === 99 && !d[3] && !store.calib[d[0]]);
const lotCount = () => Math.max(1, Math.ceil(lotParams().length / BATCH_SIZE));
let lot = { n: 0, A: null, B: null, msg: '', failed: [] };
const lotCur = () => lotParams().slice(lot.n * BATCH_SIZE, lot.n * BATCH_SIZE + BATCH_SIZE);
async function lotRead(k) {
  const M = I18N.M(); if (!midi.out || !midi.inp) { lot.msg = M.readNoOut; render(); return; }
  const b = await readBytes(); if (!b) { lot.msg = M.noReply; render(); return; }
  lot[k] = b; lot.msg = ''; lotSolve(); render();
}
function lotSolve() {
  if (!lot.A || !lot.B) return; const ps = lotCur(), used = new Set(); lot.failed = [];
  Object.values(store.calib).forEach(c => c.bytes.forEach(i => used.add(i)));
  ps.forEach((d, i) => {
    const cand = []; for (let b = 4; b < PVS.NAME_AT; b++) if (!used.has(b) && lot.A[b] === VALS_A[i] && lot.B[b] === VALS_B[i]) cand.push(b);
    if (cand.length === 1) { store.calib[d[0]] = { cc: d[0], name: d[1], max: d[2], manual: true, batch: true, bytes: cand, pts: [{ v: VALS_A[i], d: { [cand[0]]: VALS_A[i] } }, { v: VALS_B[i], d: { [cand[0]]: VALS_B[i] } }] }; used.add(cand[0]); }
    else lot.failed.push(d[0] + ' ' + d[1] + (cand.length ? ' (' + cand.map(x => '#' + x).join(' ') + ')' : ''));
  });
  persistSoon(); lot.A = lot.B = null; lot.n = 0;
}
window.__lot = () => ({ ps: lotCur().map(d => d[0]), A: VALS_A, B: VALS_B });


// ---------------------------------------------------------------- parametres a choix (formes d'onde LFO, effet) : une lecture par option, masque de bits par octet
const LFO_WAVES = ['Triangle', 'Square', 'Sawtooth', 'Ramp', 'S&H'];
const CHOICES = [[54, 'LFO1 wave', LFO_WAVES], [55, 'LFO2 wave', LFO_WAVES], [110, 'FX engine', ['Chorus', 'Ensemble', 'Reverb', 'Flanger', 'Phaser', 'TapeEcho', 'Drive']]];
let opt = { cc: 54, reads: {}, msg: '' };
async function optRead(label) {
  const M = I18N.M(); if (!midi.out || !midi.inp) { opt.msg = M.readNoOut; render(); return; }
  const b = await readBytes(); if (!b) { opt.msg = M.noReply; render(); return; }
  opt.reads[label] = b; opt.msg = ''; optSolve(); render();
}
// octets qui varient entre les options ; masque = bits qui varient ; valeur d'une option = octet & masque
function optSolve() {
  const c = CHOICES.find(x => x[0] === opt.cc), got = c[2].filter(l => opt.reads[l]); if (got.length < 2) return;
  const ref = opt.reads[got[0]], bytes = [], masks = {};
  for (let i = 0; i < PVS.NAME_AT; i++) { let m = 0; got.forEach(l => { m |= opt.reads[l][i] ^ ref[i]; }); if (m) { bytes.push(i); masks[i] = m; } }
  store.calib[opt.cc] = { cc: opt.cc, name: c[1], manual: true, choice: true, bytes, masks, options: got.map(l => ({ label: l, vals: Object.fromEntries(bytes.map(i => [i, opt.reads[l][i] & masks[i]])) })) };
  persistSoon();
}
const maskHex = m => '0x' + m.toString(16).toUpperCase().padStart(2, '0');
function overlaps() {
  const out = [], cs = Object.values(store.calib).filter(c => c.choice);
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) for (const b of cs[i].bytes) if (cs[j].bytes.includes(b) && (cs[i].masks[b] & cs[j].masks[b])) out.push(`${cs[i].name} / ${cs[j].name} #${b}`);
  return out;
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

// ---------------------------------------------------------------- edition
const LFO_W = ['Triangle', 'Square', 'Sawtooth', 'Ramp', 'S&H'];
// conversion octet -> valeur de CC (memes formules que le device Max for Live)
const CCV = { 99: x => Math.min(127, Math.round((x + 1) * 1.282828)), 24: x => Math.min(127, Math.round((x + 1) * 5.291667)), x127: x => Math.round(x * 127 / 99), raw: x => x, lfo: i => Math.floor(i * 25.4 + 12.7) };
const it = (n, b, o) => Object.assign({ n, b, m: 127, s: 0, k: 'num', max: 99, conv: '99' }, o);
const adsr = (b, cc) => ['Attack', 'Decay', 'Sustain', 'Release'].map((n, i) => it(n, b + i, { cc: cc + i }));
const EDIT = [
  ['gOsc', 'ABCD'.split('').flatMap((l, i) => [it('Wave ' + l, i, { k: 'wave', max: 127, cc: 24 + i, conv: 'raw' }), it('Coarse ' + l + ' (+ demi-tons)', 4 + 2 * i, { max: 24, cc: 115 + i, conv: '24' })])],
  ['gFilter', [it('Cutoff', 12, { cc: 74, conv: 'x127' }), it('Reso', 13, { cc: 71, conv: 'x127' }), it('Env amount', 22, { cc: 47 })]],
  ['gFenv', adsr(14, 85)], ['gAenv', adsr(18, 81)],
  ['gLfo1', [it('Wave', 48, { k: 'enum', m: 7, max: 4, opts: LFO_W, cc: 54, conv: 'lfo' }), it('Rate', 49, { cc: 72 }), it('Amount', 50, { cc: 70 })]],
  ['gLfo2', [it('Wave', 48, { k: 'enum', m: 112, s: 4, max: 4, opts: LFO_W, cc: 55, conv: 'lfo' }), it('Rate', 51, { cc: 73 }), it('Amount', 52, { cc: 28 })]],
  ['gFx', [it('FX knob 1 (rate / time / speed / tone)', 53, { cc: 92 }), it('FX knob 2 (depth / level / drive)', 54, { cc: 91 })]]
];
const getVal = (p, d) => (p.b[d.b] & d.m) >> d.s;
const setVal = (p, d, v) => { p.b[d.b] = (p.b[d.b] & ~d.m & 127) | ((v << d.s) & d.m); };
const liveOn = () => { const c = $('#liveCC'); return !!(c && c.checked && midi.out); };
const sendCC = (d, v) => { if (liveOn()) { const cc = CCV[d.conv](v); sendBytes([0xB0 | chan(), d.cc, cc], 'CC ' + d.cc + ' = ' + cc); } };
function touch(p) { if (!store.edited[sel]) { store.orig[sel] = PVS.clone(p); store.edited[sel] = true; buildList(); const rv = $('#btnRevert'); if (rv) rv.disabled = false; } persistSoon(); }
function download(bytes, fn) { const a = el('a'); a.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' })); a.download = fn; document.body.appendChild(a); a.click(); a.remove(); }
function renderEdit(panel, p, M) {
  if (!p) { panel.appendChild(el('div', 'hint', M.empty)); return; }
  const top = el('div', 'sec wide edit'); const nr = el('div', 'row2');
  const nl = el('label', '', M.edName); const ni = el('input', 'nmedit'); ni.id = 'nameEdit'; ni.maxLength = 9; ni.value = p.name.trimEnd(); nl.appendChild(ni); nr.appendChild(nl);
  ni.oninput = () => { const v = ni.value.replace(/[^\x20-\x7E]/g, '').slice(0, 9); touch(p); p.name = v.padEnd(9, ' '); for (let i = 0; i < 9; i++) p.b[PVS.NAME_AT + i] = p.name.charCodeAt(i); $('#pname').textContent = v; };
  ni.onchange = () => buildList();
  top.appendChild(nr);
  const lc = el('label', 'chk'); const cb = el('input'); cb.type = 'checkbox'; cb.id = 'liveCC'; cb.checked = liveState; cb.onchange = () => { liveState = cb.checked; }; lc.appendChild(cb); lc.appendChild(el('span', '', M.edLive)); top.appendChild(lc);
  top.appendChild(el('div', 'hint', M.edLiveHint));
  const br = el('div', 'row2');
  const bs = el('button', 'blue', M.edSendAll); bs.id = 'btnSendAll'; bs.disabled = !midi.out; bs.onclick = async () => { for (const [, items] of EDIT) for (const d of items) { const v = getVal(p, d), cc = CCV[d.conv](v); sendBytes([0xB0 | chan(), d.cc, cc], 'CC ' + d.cc + ' = ' + cc); await sleep(12); } };
  const bv = el('button', 'ghost', M.edRevert); bv.id = 'btnRevert'; bv.disabled = !store.orig[sel]; bv.onclick = () => { store.presets[sel] = PVS.clone(store.orig[sel]); delete store.orig[sel]; delete store.edited[sel]; persistSoon(); buildList(); render(); };
  const b1 = el('button', 'ghost', M.edExport1); b1.id = 'btnExport1'; b1.onclick = () => download(PVS.serializeProg(p), 'ProVS_' + sel + '_' + p.name.trim().replace(/[^\w-]+/g, '_') + '.syx');
  const ba = el('button', 'ghost', M.edExportAll); ba.id = 'btnExportAll'; ba.disabled = count() < PVS.COUNT; ba.onclick = () => download(PVS.serializeBulk(Array.from({ length: PVS.COUNT }, (_, i) => store.presets[i + 1])), 'ProVS_32_presets.syx');
  [bs, bv, b1, ba].forEach(b => br.appendChild(b)); top.appendChild(br); panel.appendChild(top);
  for (const [g, items] of EDIT) {
    const sec = el('div', 'sec'); sec.appendChild(el('h3', '', M[g]));
    for (const d of items) {
      const row = el('div', d.k === 'num' ? 'ctl' : 'ctl sw'); row.appendChild(el('div', 'n', d.n));
      if (d.k === 'num') {
        const r = el('input'); r.type = 'range'; r.min = 0; r.max = d.max; r.value = getVal(p, d); r.dataset.b = d.b; const v = el('div', 'v', String(r.value));
        r.oninput = () => { const x = +r.value; touch(p); setVal(p, d, x); v.textContent = String(x); sendCC(d, x); };
        row.appendChild(r); row.appendChild(v);
      } else {
        const sl = el('select'); (d.k === 'wave' ? window.WAVE_NAMES : d.opts).forEach((n, i) => sl.append(new Option(n, i))); sl.value = Math.min(getVal(p, d), d.max); sl.dataset.b = d.b;
        sl.onchange = () => { const x = +sl.value; touch(p); setVal(p, d, x); sendCC(d, x); }; row.appendChild(sl);
      }
      sec.appendChild(row);
    }
    if (g === 'gFx') { const row = el('div', 'ctl sw'); row.appendChild(el('div', 'n', M.edFx)); row.appendChild(el('div', 'hint', (p.b[48] & 8) ? M.edFxNew : M.edFxOld)); sec.appendChild(row); }
    panel.appendChild(sec);
  }
  panel.appendChild(el('div', 'hint wide', M.edNote));
}
let liveState = true;

// ---------------------------------------------------------------- affichage
function render() {
  const M = I18N.M(), panel = $('#panel'); panel.innerHTML = '';
  const p = store.presets[sel];
  $('#pname').textContent = p ? p.name.trimEnd() : ''; $('#pnum').textContent = p ? M.patchNo(sel) : '';
  $('#btnSendPC').disabled = !midi.out;
  $('#tabEdit').classList.toggle('act', view === 'edit'); $('#tabDiag').classList.toggle('act', view === 'diag');
  if (view === 'edit') { renderEdit(panel, p, M); $('#foot').textContent = 'ProVS Mini Editor Lite v' + APP_VERSION; return; }
  if (!p) panel.appendChild(el('div', 'hint', M.empty));
  else {
    const raw = el('div', 'sec wide'); raw.appendChild(el('h3', '', M.raw)); raw.appendChild(el('div', 'hint', M.rawHint));
    const g = el('div', 'hexgrid'); p.b.forEach((v, i) => { const s = el('span', i < 4 ? 'k' : (i >= PVS.NAME_AT ? 'nm' : ''), PVS.hex(v)); s.title = '#' + i; g.appendChild(s); });
    raw.appendChild(g); panel.appendChild(raw);
  }
  const dg = el('div', 'sec wide'); dg.appendChild(el('h3', '', M.diag)); dg.appendChild(el('div', 'hint', M.diagHint));
  const b = el('button', 'blue', M.btnActive); b.id = 'btnActive'; b.disabled = !midi.out || !midi.inp; b.onclick = readActive; dg.appendChild(b);
  if (lastBytes) { const g = el('div', 'hexgrid'); lastBytes.forEach((v, i) => { const s = el('span', lastChanged.has(i) ? 'chg' : '', PVS.hex(v)); s.title = '#' + i; g.appendChild(s); }); dg.appendChild(g); }
  if (diffText) dg.appendChild(el('div', 'diff', diffText)); panel.appendChild(dg);
  const os = el('div', 'sec wide'); os.appendChild(el('h3', '', M.optTitle)); os.appendChild(el('div', 'hint', M.optHint));
  const so = el('select'); CHOICES.forEach(c => so.append(new Option('CC ' + c[0] + ' - ' + c[1] + (store.calib[c[0]] && store.calib[c[0]].choice ? '  \u2713' : ''), c[0]))); so.value = opt.cc;
  so.onchange = () => { opt = { cc: +so.value, reads: {}, msg: '' }; render(); }; os.appendChild(so);
  CHOICES.find(c => c[0] === opt.cc)[2].forEach(l => { const b = el('button', 'blue', (opt.reads[l] ? '\u2713 ' : '') + M.optRead(l)); b.disabled = !(midi.out && midi.inp); b.onclick = () => optRead(l); os.appendChild(b); });
  if (opt.msg) os.appendChild(el('div', 'hint', opt.msg));
  const tc = el('table', 'cal'); Object.values(store.calib).filter(c => c.choice).forEach(c => { const tr = el('tr'); tr.appendChild(el('td', '', 'CC ' + c.cc)); tr.appendChild(el('td', '', c.name)); tr.appendChild(el('td', '', c.bytes.map(i => '#' + i + ' ' + maskHex(c.masks[i])).join(' '))); tr.appendChild(el('td', 'mono', c.options.map(o => o.label + '=' + c.bytes.map(i => o.vals[i]).join('/')).join('  '))); tc.appendChild(tr); });
  os.appendChild(tc); const ov = overlaps(); if (ov.length) os.appendChild(el('div', 'hint', M.optOverlap(ov.join(' ; '))));
  panel.appendChild(os);
  const lp = lotCur(), ls = el('div', 'sec wide'); ls.appendChild(el('h3', '', M.lotTitle)); ls.appendChild(el('div', 'hint', M.lotHint));
  if (!lp.length) ls.appendChild(el('div', 'hint', M.lotNone));
  else {
    if (lotCount() > 1) ls.appendChild(el('div', 'hint', M.lotOf(1, lotCount())));
    const tl = el('table', 'cal'); const h = el('tr'); ['CC', '', M.lotA, M.lotB].forEach(x => h.appendChild(el('td', '', x))); tl.appendChild(h);
    lp.forEach((d, i) => { const tr = el('tr'); tr.appendChild(el('td', '', 'CC ' + d[0])); tr.appendChild(el('td', '', d[1])); tr.appendChild(el('td', 'mono', String(VALS_A[i]))); tr.appendChild(el('td', 'mono', String(VALS_B[i]))); tl.appendChild(tr); });
    ls.appendChild(tl);
    [['A', M.lotReadA], ['B', M.lotReadB]].forEach(([k, t]) => { const b = el('button', 'blue', (lot[k] ? '\u2713 ' : '') + t); b.id = 'lot' + k; b.disabled = !(midi.out && midi.inp); b.onclick = () => lotRead(k); ls.appendChild(b); });
  }
  if (lot.msg) ls.appendChild(el('div', 'hint', lot.msg));
  if (lot.failed.length) ls.appendChild(el('div', 'hint', M.lotFail(lot.failed.join(' ; '))));
  panel.appendChild(ls);
  const cs = el('div', 'sec wide'); cs.appendChild(el('h3', '', M.calTitle)); cs.appendChild(el('div', 'hint', M.calHint));
  const sl = el('select'); CC_LIST.forEach(d => sl.append(new Option('CC ' + d[0] + ' - ' + d[1] + (store.calib[d[0]] ? '  \u2713' : ''), d[0]))); sl.value = wiz.cc;
  sl.onchange = () => { wiz = { cc: +sl.value, reads: {}, msg: '' }; render(); }; cs.appendChild(sl);
  const cd = CC_LIST.find(x => x[0] === wiz.cc), can = !!(midi.out && midi.inp);
  [['min', M.wizMin(cd[1])], ['max', M.wizMax(cd[1])], ['mid', M.wizMid(cd[1])]].forEach(([k, t]) => { const b = el('button', k === 'mid' ? 'ghost' : 'blue', (wiz.reads[k] ? '\u2713 ' : '') + t); b.disabled = !can; b.onclick = () => wizRead(k); cs.appendChild(b); });
  if (wiz.msg) cs.appendChild(el('div', 'hint', wiz.msg));
  const cur = store.calib[wiz.cc]; if (cur && wiz.reads.min && wiz.reads.max) cs.appendChild(el('div', 'hint', cur.bytes.length ? M.wizOk(cur.bytes.map(i => '#' + i).join(' ')) : M.wizNone));
  const tb = el('table', 'cal'); CC_LIST.forEach(d => { const r = store.calib[d[0]]; if (!r) return; const tr = el('tr'); tr.appendChild(el('td', '', 'CC ' + d[0])); tr.appendChild(el('td', '', d[1])); tr.appendChild(el('td', '', r.bytes.length ? r.bytes.map(i => '#' + i).join(' ') : M.calNone)); tr.appendChild(el('td', 'mono', r.pts.map(p => p.v + '\u2192' + r.bytes.map(i => p.d[i]).join('/')).join('  '))); tb.appendChild(tr); });
  cs.appendChild(tb); panel.appendChild(cs);
  $('#foot').textContent = 'ProVS Mini Editor Lite v' + APP_VERSION;
}
function buildList() {
  const ul = $('#list'); ul.innerHTML = ''; const f = filter.toLowerCase();
  for (let n = 1; n <= PVS.COUNT; n++) {
    const p = store.presets[n]; if (!p) continue;
    if (f && !(p.name.toLowerCase().includes(f) || String(n) === f)) continue;
    const li = el('li', n === sel ? 'sel' : ''); li.appendChild(el('b', '', String(n))); li.appendChild(el('span', '', p.name.trimEnd())); if (store.edited[n]) { li.classList.add('mod'); li.appendChild(el('i', '', '\u25CF')); li.title = I18N.M().edited; }
    li.onclick = () => { sel = n; if ($('#follow').checked && midi.out) sendPC(n); render(); buildList(); };
    ul.appendChild(li);
  }
}
function wire() {
  $('#btnRead').onclick = readAll; $('#btnImport').onclick = () => $('#filePick').click();
  $('#filePick').onchange = e => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; };
  $('#btnSendPC').onclick = () => sendPC(sel);
  $('#tabEdit').onclick = () => { view = 'edit'; render(); }; $('#tabDiag').onclick = () => { view = 'diag'; render(); };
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

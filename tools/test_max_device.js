'use strict';
/* Verifie max-device/Pro_VS_Mini_Controller_1.1.amxd : structure, puis execute le module v8 avec un faux Dict/patcher sur un ProVSPresets.json (argument ou variable PROVS_JSON).
   Usage : node tools/test_max_device.js [ProVSPresets.json] */
const fs = require('fs'), path = require('path'); let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('ECHEC ' + m); } };
const f = path.join(__dirname, '..', 'max-device', 'Pro_VS_Mini_Controller_1.1.amxd'), b = fs.readFileSync(f);
ok(b.toString('latin1', 0, 4) === 'ampf' && b.toString('latin1', 8, 12) === 'mmmm' && b.toString('latin1', 24, 28) === 'ptch', 'en-tete');
ok(b.readUInt32LE(28) === b.length - 32, 'longueur du bloc ptch');
const P = JSON.parse(b.slice(32).toString('utf-8').replace(/\0+$/, '')).patcher, ids = P.boxes.map(x => x.box.id), by = {}; P.boxes.forEach(x => by[x.box.id] = x.box);
ok(new Set(ids).size === ids.length, 'ids uniques');
P.lines.forEach(l => { ok(by[l.patchline.source[0]] && by[l.patchline.destination[0]], 'ligne vers un objet inconnu'); });
const out = {}; P.lines.forEach(l => (out[l.patchline.source[0]] = out[l.patchline.source[0]] || []).push(l.patchline.destination[0]));
// chaque controle envoie, directement ou via un sous-patch/expr, vers un [s --nom] ; le recepteur [r --nom] mene a un ctlout : CC attendus
const CC = { wave_a: 24, wave_b: 25, wave_c: 26, wave_d: 27, fine_a: 111, fine_b: 112, fine_c: 113, fine_d: 114, coarse_a: 115, coarse_b: 116, coarse_c: 117, coarse_d: 118, filt_cutoff: 74, filt_reso: 71, filt_env_amt: 47,
  filt_env_a: 85, filt_env_d: 86, filt_env_s: 87, filt_env_r: 88, amp_env_a: 81, amp_env_d: 82, amp_env_s: 83, amp_env_r: 84, lfo1_amt: 70, lfo1_rate: 72, lfo2_amt: 28, lfo2_rate: 73, fx_depth: 91, chorus_rate: 92, lfo1_tab: 54, lfo2_tab: 55, fx_engine_menu: 110 };
const sendTarget = start => { const seen = new Set(), q = [start]; while (q.length) { const x = q.shift(); if (seen.has(x)) continue; seen.add(x); const t = by[x].text || ''; if (/^s --/.test(t)) return t.slice(4); (out[x] || []).forEach(d => q.push(d)); } return null; };
const rcv = n => P.boxes.filter(x => x.box.text === 'r --' + n).map(x => x.box.id);
const ctl = n => { for (const r of rcv(n)) { const q = [r], seen = new Set(); while (q.length) { const x = q.shift(); if (seen.has(x)) continue; seen.add(x); const m = /^ctlout (\d+)$/.exec(by[x].text || ''); if (m) return +m[1]; (out[x] || []).forEach(d => q.push(d)); } } return null; };
let nCtl = 0;
for (const [v, cc] of Object.entries(CC)) {
  const d = P.boxes.find(x => x.box.varname === v); ok(d, 'controle absent : ' + v); if (!d) continue;
  const s = sendTarget(d.box.id); const real = s && ctl(s); ok(real === cc, v + ' -> --' + s + ' -> ctlout ' + real + ' (attendu ' + cc + ')'); nCtl++;
}
ok(by['obj-79'].text === 'ctlout 110', 'FX engine sur CC 110');
for (const [v, n] of [['filt_env_amt', 99], ['fx_depth', 99], ['chorus_rate', 99]]) { const d = P.boxes.find(x => x.box.varname === v).box; ok(P.lines.some(l => l.patchline.source[0] === d.id && /^p 99to127$/.test(by[l.patchline.destination[0]].text)), v + ' passe par p 99to127'); }
ok(P.boxes.find(x => x.box.varname === 'lfo2_amt').box.saved_attribute_attributes.valueof.parameter_mmax === 99, 'LFO2 amount 0-99');
const tab = v => P.boxes.find(x => x.box.varname === v).box.saved_attribute_attributes.valueof.parameter_enum;
ok(tab('lfo1_tab').length === 5 && tab('lfo2_tab').length === 5 && tab('fx_engine_menu').length === 7, 'enumerations 5 / 5 / 7');
const js = process.argv[2] || process.env.PROVS_JSON;
if (js && fs.existsSync(js)) {
  const data = JSON.parse(fs.readFileSync(js, 'utf-8')); const calls = {}, texts = [];
  function Dict() { this.d = null; } Dict.prototype.import_json = function () { this.d = data; }; Dict.prototype.getkeys = function (k) { return this.d[k] ? Object.keys(this.d[k]) : null; };
  Dict.prototype.get = function (k) { let o = this.d; for (const s of k.split('::')) { if (o == null) return null; o = o[s]; } return o === undefined ? null : o; };
  function Task() { } Task.prototype.schedule = function () { };
  const code = P.boxes.find(x => x.box.maxclass === 'v8.codebox').box.code.replace(/^inlets = 1;\noutlets = 1;/m, '').replace(/this\.patcher/g, 'patcher');
  const patcher = { getnamed: n => ({ message: (_, v) => { calls[n] = v; } }) };
  const api = new Function('inlets', 'outlets', 'outlet', 'Dict', 'Task', 'patcher', code + '\nreturn {msg_int, init, bang};')(1, 1, (...a) => texts.push(a[2]), Dict, Task, patcher);
  ok(typeof api.bang === 'function', 'fonction bang presente'); api.init(); ok(/JSON charg/.test(texts[0] || ''), 'init : ' + texts[0]);
  const pc = n => { for (const k of Object.keys(calls)) delete calls[k]; api.msg_int(0xC0); api.msg_int(n); };
  const pr = n => data.presets[n].b;
  for (const n of [0, 1, 7, 29]) {
    pc(n); const p = pr(n + 1);
    ok(Object.keys(calls).length === 31, 'preset ' + (n + 1) + ' : ' + Object.keys(calls).length + ' controles mis a jour (attendu 31 : 27 regles + 4 doublons menu/dial)');
    ok(calls.wave_a === p[0] && calls.wavemenu_a === p[0] && calls.wave_d === p[3], 'ondes');
    ok(calls.coarse_a === p[4] && calls.coarse_b === p[6] && calls.coarse_c === p[8] && calls.coarse_d === p[10], 'coarse');
    ok(calls.filt_cutoff === Math.round(p[12] * 127 / 99) && calls.filt_reso === Math.round(p[13] * 127 / 99), 'cutoff / reso (x127/99)');
    ok(calls.filt_env_a === p[14] && calls.filt_env_s === p[16] && calls.amp_env_a === p[18] && calls.amp_env_s === p[20] && calls.amp_env_r === p[21] && calls.filt_env_amt === p[22], 'enveloppes / amount');
    ok(calls.lfo1_tab === (p[48] & 7) && calls.lfo2_tab === ((p[48] >> 4) & 7) && calls.lfo1_rate === p[49] && calls.lfo1_amt === p[50] && calls.lfo2_rate === p[51] && calls.lfo2_amt === p[52], 'LFO');
    ok(calls.chorus_rate === p[53] && calls.fx_depth === p[54], 'FX');
    ok(calls.fine_a === undefined && calls.fx_engine_menu === undefined && calls.modulation === undefined, 'fine / effet / modulation jamais initialises');
    console.log('preset ' + (n + 1) + ' :', texts[texts.length - 1].replace('\n', ' | '), '| controles :', Object.keys(calls).length);
  }
  pc(99); ok(/absent/.test(texts[texts.length - 1]), 'preset hors JSON');
  for (const x of [0xB0, 74, 5, 0xF0, 1, 2, 0xF7, 0xC0, 3]) api.msg_int(x);       // CC et SysEx ignores, PC 3 = preset 4
  ok(/Preset 4/.test(texts[texts.length - 1]), 'PC apres SysEx');
} else console.log('(pas de JSON : test du module v8 ignore)');
console.log(nCtl + ' controles verifies ; ' + (bad ? bad + ' anomalie(s)' : 'TOUT OK')); process.exit(bad ? 1 : 0);

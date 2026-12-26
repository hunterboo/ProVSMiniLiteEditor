'use strict';
/* Construit max-device/Pro_VS_Mini_Controller_<version>.amxd a partir du device de l'utilisateur (mise en page, fonctions « Send All » / canal / ctlout conserves) :
   - ajoute un module v8 qui, sur Program Change, lit les octets du preset dans ProVSPresets.json et met les controles a jour (« set » : aucun CC renvoye) ;
   - corrige 4 echelles (Filter Env Amount, FX Amount, FX Rate -> 0-99 vers 0-127 ; LFO 2 Amount 0-99) ;
   - LFO 1/2 Wave : 5 formes (Tri, Sqr, Saw, Rmp, S&H) ; FX Engine : 7 effets via CC 110 (firmware 3.0.0).
   Usage : node tools/build_device.js <Pro_VS_Mini_Controller_1.0.amxd> [version]   (defaut : 1.1) */
const fs = require('fs'), path = require('path');
const SRC = process.argv[2], VERSION = process.argv[3] || '1.1';
if (!SRC) { console.error('Usage : node tools/build_device.js <Pro_VS_Mini_Controller_1.0.amxd> [version]'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'max-device', `Pro_VS_Mini_Controller_${VERSION}.amxd`);
const src = fs.readFileSync(SRC), HEADER = src.slice(0, 24);
if (src.toString('latin1', 24, 28) !== 'ptch') throw new Error('fichier .amxd inattendu');
const root = JSON.parse(src.slice(32).toString('utf-8').replace(/\0+$/, '')), P = root.patcher;
const B = id => { const x = P.boxes.find(b => b.box.id === id); if (!x) throw new Error('objet introuvable : ' + id); return x.box; };
const byVar = v => { const x = P.boxes.find(b => b.box.varname === v); if (!x) throw new Error('varname introuvable : ' + v); return x.box; };
const expect = (id, text) => { if (B(id).text !== text) throw new Error(id + ' : « ' + B(id).text + ' » au lieu de « ' + text + ' »'); };
let nid = 0; const used = new Set(P.boxes.map(b => b.box.id)); const id = () => { let s; do { s = 'obj-pv' + (++nid); } while (used.has(s)); used.add(s); return s; };
const link = (s, so, d, di) => P.lines.push({ patchline: { destination: [d, di], source: [s, so] } });

// 1. noms de scripting simples (les varname automatiques « live.menu[1] »... sont fragiles)
const REN = { 'live.menu': 'wavemenu_a', 'live.menu[1]': 'wavemenu_b', 'live.menu[2]': 'wavemenu_c', 'live.menu[3]': 'wavemenu_d', 'live.tab': 'lfo1_tab', 'live.tab[1]': 'lfo2_tab', 'live.tab[2]': 'fx_engine_menu' };
const names = JSON.stringify(P.boxes.map(b => b.box.text || ''));
for (const [o, n] of Object.entries(REN)) { if (names.includes('"' + o + '"')) throw new Error('varname utilise dans un texte : ' + o); byVar(o).varname = n; }

// 2. LFO 1 / LFO 2 : 5 formes, CC 54 / 55 = milieu de 5 plages egales de 0-127 (a verifier au synthe)
for (const [tab, mul] of [['lfo1_tab', 'obj-69'], ['lfo2_tab', 'obj-72']]) {
  expect(mul, '* 43'); const t = byVar(tab).saved_attribute_attributes.valueof;
  t.parameter_enum = ['Tri', 'Sqr', 'Saw', 'Rmp', 'S&H']; t.parameter_mmax = 4; B(mul).text = 'expr int($i1*25.4+12.7)'; B(mul).numinlets = 1;
}
// 3. FX Engine : 7 effets, CC 110 (0-18 chorus, 19-36 ensemble, 37-54 reverb, 55-73 flanger, 74-91 phaser, 92-109 tape echo, 110-127 drive) ; menu deroulant (la tab de 104 px ne tient pas 7 entrees)
{
  const fx = byVar('fx_engine_menu'); expect('obj-85', '* 43'); expect('obj-79', 'ctlout 9');
  fx.maxclass = 'live.menu'; ['multiline', 'num_lines_patching', 'num_lines_presentation'].forEach(k => delete fx[k]); fx.appearance = 1; fx.presentation_rect = [912, 74, 104, 15];
  const v = fx.saved_attribute_attributes.valueof; v.parameter_enum = ['Chorus', 'Ensemble', 'Reverb', 'Flanger', 'Phaser', 'Tape Echo', 'Drive']; v.parameter_mmax = 6; delete v.parameter_unitstyle;
  B('obj-85').text = 'expr $i1*18+9'; B('obj-85').numinlets = 1; B('obj-79').text = 'ctlout 110';
}
// 4. echelles : Filter Env Amount (CC 47), FX Amount (CC 91), FX Rate (CC 92) affichent 0-99 mais envoyaient la valeur brute (max 99 au lieu de 127) -> meme sous-patch 99to127 que les autres ; LFO 2 Amount : plage 0-99
const proto = B('obj-9');
for (const [dial, snd] of [['filt_env_amt', 'obj-65'], ['fx_depth', 'obj-114'], ['chorus_rate', 'obj-117']]) {
  const d = byVar(dial), ln = P.lines.find(l => l.patchline.source[0] === d.id && l.patchline.destination[0] === snd); if (!ln) throw new Error('liaison absente : ' + dial);
  const c = JSON.parse(JSON.stringify(proto)); c.id = id(); c.patching_rect = [B(snd).patching_rect[0], B(snd).patching_rect[1] - 30, 55, 20]; P.boxes.push({ box: c });
  ln.patchline.destination = [c.id, 0]; link(c.id, 0, snd, 0);
}
byVar('lfo2_amt').saved_attribute_attributes.valueof.parameter_mmax = 99;

// 5. initialisation depuis le JSON (octets du preset -> controles)
const w = (o, b, k, max, m, s) => ({ o: Array.isArray(o) ? o : [o], b, m: m || 127, s: s || 0, k, max });
const MAP = [];
'abcd'.split('').forEach((x, i) => { MAP.push(w(['wavemenu_' + x, 'wave_' + x], i, 'raw', 127)); MAP.push(w('coarse_' + x, 4 + 2 * i, 'raw', 24)); });
MAP.push(w('filt_cutoff', 12, 'x127', 127), w('filt_reso', 13, 'x127', 127));
['a', 'd', 's', 'r'].forEach((x, i) => { MAP.push(w('filt_env_' + x, 14 + i, 'raw', 99)); MAP.push(w('amp_env_' + x, 18 + i, 'raw', 99)); });
MAP.push(w('filt_env_amt', 22, 'raw', 99), w('lfo1_tab', 48, 'raw', 4, 7, 0), w('lfo1_rate', 49, 'raw', 99), w('lfo1_amt', 50, 'raw', 99), w('lfo2_rate', 51, 'raw', 99), w('lfo2_amt', 52, 'raw', 99), w('lfo2_tab', 48, 'raw', 4, 112, 4), w('chorus_rate', 53, 'raw', 99), w('fx_depth', 54, 'raw', 99));
MAP.forEach(m => m.o.forEach(n => byVar(n)));          // chaque cible doit exister
const code = fs.readFileSync(path.join(__dirname, 'max_device.tpl.js'), 'utf-8').replace('__MAP__', JSON.stringify(MAP)).replace('__BUILD__', 'build ' + new Date().toISOString().slice(5, 16).replace('T', ' '));
new Function('inlets', 'outlets', 'outlet', 'Dict', 'Task', code.replace(/^inlets = 1;\noutlets = 1;/m, ''));
const vm = id(), lb = id(), cm = id();
P.boxes.push({ box: { id: vm, maxclass: 'v8.codebox', filename: '', numinlets: 1, numoutlets: 1, outlettype: [''], fontname: 'Arial Bold', fontsize: 10, patching_rect: [1096, 1340, 420, 130], code } });
P.boxes.push({ box: { id: lb, maxclass: 'newobj', numinlets: 1, numoutlets: 1, outlettype: ['bang'], fontname: 'Arial Bold', fontsize: 10, patching_rect: [1020, 1340, 60, 20], text: 'loadbang' } });
const info = JSON.parse(JSON.stringify(B('obj-295'))); info.id = cm; info.varname = 'presetinfo'; info.text = 'Preset'; info.presentation_rect = [1032, 16, 84, 60]; info.patching_rect = [1540, 1340, 100, 40]; P.boxes.push({ box: info });
B('obj-295').text = 'Pro VS Mini Controller ' + VERSION;
link('obj-217', 0, vm, 0); link(lb, 0, vm, 0); link(vm, 0, cm, 0);

const json = Buffer.from(JSON.stringify(root, null, '    ').replace(/\n/g, '\r\n') + '\0', 'utf-8');
const len = Buffer.alloc(4); len.writeUInt32LE(json.length); fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([HEADER, Buffer.from('ptch', 'latin1'), len, json]));
console.log(`${MAP.length} regles d'initialisation -> ${OUT} (${Math.round(fs.statSync(OUT).size / 1024)} Ko)`);

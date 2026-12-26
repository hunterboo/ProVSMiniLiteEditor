// Autotest : checksum, analyse / reecriture des messages SysEx Pro VS Mini.
// Usage : node tools/selftest.js [fichier.syx ...]   (les .syx sont des donnees Behringer : ils ne sont pas dans le depot)
const fs = require('fs');
const P = require('../renderer/provs.js');
let bad = 0; const fail = m => { bad++; console.log('KO  ' + m); };
// message synthetique : preset 64 octets, nom « TEST     »
const b = new Array(64).fill(0); b[0] = 5; b[3] = 127; 'TEST     '.split('').forEach((c, i) => b[55 + i] = c.charCodeAt(0));
const msg = P.serializeProg({ name: 'TEST', b });
if (msg.length !== 75) fail('longueur 0x17 ' + msg.length);
const r = P.parse(msg); if (!r || r.kind !== 'prog' || !r.ok || r.presets[0].name !== 'TEST     ' || !P.same(r.presets[0], { b })) fail('aller-retour 0x17');
const bad1 = msg.slice(); bad1[10] ^= 1; const rb = P.parse(bad1); if (!rb || rb.ok) fail('checksum faux non detecte');
const data = []; for (let i = 0; i < 32; i++) data.push(...b.map((v, j) => j === 0 ? i : v));
const bulk = [...P.HEAD, 0x12, ...data, P.checksum(data), 0xF7];
const rk = P.parse(bulk); if (!rk || rk.kind !== 'bulk' || !rk.ok || rk.presets.length !== 32 || rk.presets[31].b[0] !== 31) fail('bulk 0x12');
if (P.split([...msg, ...bulk]).length !== 2) fail('decoupage');
for (const f of process.argv.slice(2)) {
  const ms = P.split(fs.readFileSync(f)).map(P.parse).filter(Boolean);
  console.log(f + ' : ' + ms.map(m => m.kind + (m.ok ? '' : ' (CHECKSUM FAUX)') + ' x' + m.presets.length).join(', '));
  if (ms.some(m => !m.ok)) bad++;
}
console.log('selftest : ' + bad + ' anomalie(s)'); process.exit(bad ? 1 : 0);

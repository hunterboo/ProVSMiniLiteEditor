'use strict';
/* Behringer Pro VS Mini : messages SysEx (verifies sur captures USB et sur le synthe, firmware 2.0.3).
   En-tete : F0 00 20 32 00 01 33 <cmd> ...
   cmd 0x17 : un preset  = 65 octets (64 de preset + 1 octet 0) + checksum + F7  (75 octets)
   cmd 0x12 : « Prog Bulk SysEx Send » du menu = 32 presets x 64 octets + checksum + F7 (2058 octets)
   checksum = (128 - somme(octets de donnees) mod 128) mod 128
   Preset (64 octets) : 0-3 = formes d'onde A-D (0-127) ; 55-63 = nom (9 caracteres, completes par des espaces) ; 4-54 : pas encore decode. */
(function (root) {
  const HEAD = [0xF0, 0x00, 0x20, 0x32, 0x00, 0x01, 0x33];
  const REQUEST_CURRENT = [...HEAD, 0x00, 0x00, 0xF7];     // « donne-moi le preset actif » (observe avec SynthTribe)
  const PRESET_LEN = 64, NAME_AT = 55, NAME_LEN = 9, COUNT = 32;
  const checksum = data => { let s = 0; for (const b of data) s += b; return (128 - (s % 128)) % 128; };
  const hasHead = m => HEAD.every((x, i) => m[i] === x);
  const nameOf = b => String.fromCharCode(...b.slice(NAME_AT, NAME_AT + NAME_LEN)).replace(/[^\x20-\x7E]/g, '?');
  const mk = b => ({ name: nameOf(b), b: Array.from(b) });
  // -> { kind:'prog'|'bulk', presets:[{name,b}], ok:bool (checksum) } ou null
  function parse(m) {
    if (!m || m.length < 10 || m[0] !== 0xF0 || m[m.length - 1] !== 0xF7 || !hasHead(m)) return null;
    const cmd = m[7], data = Array.from(m.slice(8, m.length - 2)), ok = checksum(data) === m[m.length - 2];
    if (cmd === 0x17 && data.length === PRESET_LEN + 1) return { kind: 'prog', ok, presets: [mk(data.slice(0, PRESET_LEN))] };
    if (cmd === 0x12 && data.length === PRESET_LEN * COUNT) { const p = []; for (let i = 0; i < COUNT; i++) p.push(mk(data.slice(i * PRESET_LEN, (i + 1) * PRESET_LEN))); return { kind: 'bulk', ok, presets: p }; }
    return null;
  }
  // Decoupe un flux d'octets (fichier .syx) en messages F0..F7
  function split(bytes) { const out = []; let cur = []; for (const x of bytes) { if (x === 0xF0) cur = [x]; else if (cur.length) { cur.push(x); if (x === 0xF7) { out.push(cur); cur = []; } } } return out; }
  function serializeProg(p) { const d = [...p.b, 0]; return [...HEAD, 0x17, ...d, checksum(d), 0xF7]; }
  function serializeBulk(list) { const d = []; for (let i = 0; i < COUNT; i++) d.push(...list[i].b); return [...HEAD, 0x12, ...d, checksum(d), 0xF7]; }
  const clone = p => ({ name: p.name, b: p.b.slice() });
  const same = (a, b) => a.b.length === b.b.length && a.b.every((x, i) => x === b.b[i]);
  const hex = x => x.toString(16).toUpperCase().padStart(2, '0');
  root.PVS = { HEAD, REQUEST_CURRENT, PRESET_LEN, NAME_AT, NAME_LEN, COUNT, checksum, parse, split, serializeProg, serializeBulk, clone, same, hex, nameOf };
  if (typeof module !== 'undefined') module.exports = root.PVS;
})(typeof window !== 'undefined' ? window : globalThis);

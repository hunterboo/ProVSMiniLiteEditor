// Pro VS Mini Controller - initialisation des controles depuis le JSON de l'editeur (injecte par tools/build_device.js).
// Entree : octets bruts de [midiin] (Program Change) et bang de [loadbang]. Sortie 0 : texte du commentaire (numero + nom du preset).
// Les controles sont mis a jour par « set <valeur> » : aucune sortie, donc aucun CC renvoye au synthe.
inlets = 1;
outlets = 1;

var MAP = __MAP__;          // [{o: [varnames], b: octet du preset, m: masque, s: decalage, k: raw | x127, max: valeur maxi}]
var DEFAULT_PATHS = ["~/AppData/Roaming/ProVS Mini Editor Lite/ProVSPresets.json", "~/Library/Application Support/ProVS Mini Editor Lite/ProVSPresets.json"];
var BUILD = "__BUILD__";
var dict = null, lastLoad = 0, inited = false;
var rs = 0, d1 = 0, cnt = 0, need = 2, inSysex = false;

function label(l1, l2) { outlet(0, "set", l1 + (l2 ? "\n" + l2 : "")); }
function msg_int(b) {
    if (b >= 0xF8) return;
    if (b >= 0x80) {
        if (b === 0xF0) { inSysex = true; rs = 0; return; }
        if (b === 0xF7) { inSysex = false; return; }
        if (b >= 0xF0) { rs = 0; return; }
        rs = b; need = ((b & 0xF0) === 0xC0 || (b & 0xF0) === 0xD0) ? 1 : 2; cnt = 0; inSysex = false; return;
    }
    if (inSysex || !rs) return;
    if (cnt === 0) { d1 = b; if (need === 1) handle(rs, d1); else cnt = 1; return; }
    cnt = 0; handle(rs, d1, b);
}
function handle(st, a) {
    if ((st & 0xF0) !== 0xC0) return;
    if (new Date().getTime() - lastLoad > 10000) load();     // l'editeur a pu mettre le JSON a jour
    show(a);
}
function load() {
    var ok = false;
    for (var i = 0; i < DEFAULT_PATHS.length && !ok; i++) {
        try { var d = new Dict(); d.import_json(DEFAULT_PATHS[i]); var ks = d.getkeys("presets"); if (ks !== null && ks !== undefined) { dict = d; ok = true; } } catch (e) { }
    }
    lastLoad = new Date().getTime();
    if (!ok) { dict = null; label("JSON introuvable", "Lancer l'editeur ProVS"); }
    return ok;
}
function setCtl(name, v) {
    var o = this.patcher.getnamed(name);
    if (o) o.message("set", v);
}
function conv(m, byte) {
    var n = (byte & m.m) >> m.s;
    if (m.k === "x127") n = Math.round(n * 127 / 99);
    return Math.max(0, Math.min(m.max, n));
}
function show(pc) {
    if (!dict) return;
    var key = "" + (pc + 1), nm = null, b = null;                 // Program Change 0 = preset 1 (cles « 1 » a « 32 » du JSON)
    try { nm = dict.get("presets::" + key + "::name"); } catch (e) { nm = null; }
    var head = "Preset " + (pc + 1);
    if (nm === null || nm === undefined) { label(head + " (absent du JSON)", ""); return; }
    try { b = dict.get("presets::" + key + "::b"); } catch (e) { b = null; }
    if (b === null || b === undefined || typeof b === "string" || typeof b.length !== "number" || b.length < 55) { label(head + "\n" + nm, "octets non lus : « Lire les 32 presets »"); return; }
    for (var i = 0; i < MAP.length; i++) {
        var m = MAP[i], v = conv(m, b[m.b]);
        for (var j = 0; j < m.o.length; j++) setCtl(m.o[j], v);
    }
    label(head + "\n" + ("" + nm).replace(/\s+$/, ""), "");
}
function init() { if (inited) return; inited = true; if (load()) label("JSON charge", ""); }
function bang() { loadbang(); }
function loadbang() { var t = new Task(init, this); t.schedule(800); }

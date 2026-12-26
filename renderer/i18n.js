'use strict';
/* ProVS Mini Editor Lite - textes d'interface FR/EN */
(function (root) {
  const KEY = 'provs.lang';
  let lang = 'fr';
  try { const s = localStorage.getItem(KEY); lang = (s === 'fr' || s === 'en') ? s : ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en'); } catch (e) {}
  const T = {
    fr: {
      title: 'Pro VS Mini', sub: 'Editor Lite', langTitle: 'Switch to English',
      midi: 'MIDI', midiIn: 'Entrée MIDI', midiOut: 'Sortie MIDI', channel: 'Canal', midiInit: "MIDI en cours d'initialisation…",
      midiNone: 'Aucun port MIDI trouvé', midiDenied: 'Accès MIDI refusé : ', midiOk: (i, o) => `${i} entrée(s), ${o} sortie(s)`,
      follow: 'Envoyer un Program Change au clic', followTitle: "Cliquer sur un preset dans la liste le charge sur le synthé (Program Change).",
      patches: 'Presets',
      btnRead: 'Lire les 32 presets du synthé', btnReadTitle: "Envoie un Program Change puis une demande de preset pour chacun des 32 presets (aucune écriture dans le synthé). Fermez SynthTribe et les autres logiciels MIDI avant.",
      btnReadStop: 'Arrêter la lecture',
      btnImport: 'Importer un fichier .syx…', btnImportTitle: "Lit un fichier SysEx : un preset (SynthTribe) ou les 32 presets (« Prog Bulk SysEx Send »).",
      bulkHint: "Astuce : sur le synthé, menu « Prog Bulk SysEx Send » envoie les 32 presets d'un coup ; l'éditeur les reçoit directement.",
      reading: (n, t) => `Lecture du preset ${n}/${t}…`, readDone: (n, bad) => `${n} preset(s) lus` + (bad ? ` — ${bad} sans réponse ou checksum faux` : ''),
      readNoOut: 'Choisissez la sortie et l\'entrée MIDI du synthé.', readCancel: 'Lecture interrompue.',
      imported: n => `${n} preset(s) importé(s)`, importNone: 'Aucun message SysEx Pro VS reconnu dans ce fichier.', badSum: ' (checksum faux)',
      importConfirm: 'Les presets actuels de la liste seront remplacés. Continuer ?',
      storeState: (n, p) => `${n} preset(s) mémorisés — ${p}`, browser: "Mode navigateur : rien n'est mémorisé.", saveFail: e => 'Enregistrement impossible : ' + e,
      search: 'Rechercher…', empty: 'Aucun preset. Lisez les presets du synthé ou importez un fichier .syx.',
      tabEdit: 'Édition', tabDiag: 'Calibration / diagnostic',
      edName: 'Nom (9 caractères)', edLive: 'Envoyer les changements au synthé en direct (CC)', edLiveHint: "Chaque réglage modifié envoie le CC correspondant : on l'entend tout de suite. Pour garder le son sur le synthé, ENREGISTRE le preset (Write) sur le synthé.",
      edSendAll: 'Envoyer tout le preset au synthé (CC)', edRevert: 'Annuler mes modifications', edExport1: 'Exporter ce preset (.syx)', edExportAll: 'Exporter les 32 presets (.syx)',
      edNote: "Les modifications sont mémorisées dans l'éditeur (JSON) et lues par le device Max for Live. Fine A-D, l'effet choisi, la modulation et le portamento ne sont pas lisibles dans le preset : non éditables ici.",
      edFx: "Famille d'effet (lecture seule)", edFxOld: 'Chorus / Ensemble / Reverb', edFxNew: 'Flanger / Phaser / Tape Echo / Drive',
      gOsc: 'Oscillateurs', gFilter: 'Filtre', gFenv: 'Enveloppe de filtre', gAenv: "Enveloppe d'ampli", gLfo1: 'LFO 1', gLfo2: 'LFO 2', gFx: 'Effet', edited: 'modifié',
      patchNo: n => `Preset ${n}`, nameLabel: 'Nom du preset',
      waves: 'Formes d\'onde (octets 0-3, vérifiées)', wave: 'Onde', raw: 'Octets du preset (hexadécimal, 0-63)',
      rawHint: "Octets 0-3 : formes d'onde ; 55-63 : nom ; les autres ne sont pas encore décodés.",
      diag: 'Diagnostic : quel octet change ?', diagHint: "Tournez un potard sur le synthé (ou envoyez un CC), puis cliquez « Relire le preset actif » : les octets qui ont changé depuis la lecture précédente s'affichent. C'est ce qui permettra de décoder le preset.",
      lotTitle: 'Calibration par lot (paramètres 0-99)', lotHint: "Plus rapide : règle TOUS les paramètres de la liste sur la valeur « Lot A » (l'écran du synthé les affiche), enregistre le preset une seule fois, clique « Lire lot A ». Recommence avec « Lot B ». L'éditeur retrouve l'octet de chaque paramètre. Utilise un preset sans importance.", lotNone: 'Plus aucun paramètre 0-99 à calibrer.', lotOf: (n, t) => `Lot ${n}/${t} (les suivants apparaîtront ensuite)`, lotA: 'Lot A', lotB: 'Lot B', lotReadA: 'Lire lot A (valeurs enregistrées)', lotReadB: 'Lire lot B (valeurs enregistrées)', lotFail: s => `Non résolus (à refaire en un par un ou revérifier la valeur réglée) : ${s}`,
      optTitle: 'Paramètres à choix (formes d\'onde LFO, effet)', optHint: "Une lecture par option : choisis l'option sur le synthé, ENREGISTRE le preset, clique le bouton de l'option. Les octets (#) et bits (masque) qui changent s'affichent après 2 options lues. Ne touche à rien d'autre pendant la série.", optRead: l => `Lire : ${l} (enregistré)`, optOverlap: s => `Attention : des bits se chevauchent (${s}) : une option a peut-être été mal lue.`,
      calTitle: 'Calibration manuelle des CC', calHint: "Le synthé ne renvoie que le preset ENREGISTRÉ. Pour chaque paramètre : règle le potard sur le synthé, ENREGISTRE le preset (Write), puis clique le bouton « Lire ». L'éditeur compare les lectures et note l'octet qui change. Utilise un preset sans importance.", wizMin: n => `Lire : ${n} au minimum (enregistré)`, wizMax: n => `Lire : ${n} au maximum (enregistré)`, wizMid: n => `Lire : ${n} au milieu (facultatif)`, wizOk: s => `Octet(s) qui suivent ce paramètre : ${s}`, wizNone: "Aucun octet n'a changé : le preset a-t-il bien été enregistré après chaque réglage ?", calNone: 'aucun octet',
      btnActive: 'Relire le preset actif', btnSendPC: 'Envoyer le Program Change', diffNone: 'Aucun octet modifié depuis la lecture précédente.',
      diffTitle: n => `${n} octet(s) modifié(s) :`, noReply: 'Pas de réponse du synthé (fermez SynthTribe / autres logiciels MIDI).',
      lastIn: x => 'Reçu : ' + x, lastOut: x => 'Envoyé : ' + x, sysexIn: (k, ok) => (k === 'bulk' ? '32 presets (Prog Bulk SysEx)' : 'preset (SysEx)') + (ok ? '' : ' — checksum faux')
    },
    en: {
      title: 'Pro VS Mini', sub: 'Editor Lite', langTitle: 'Passer en français',
      midi: 'MIDI', midiIn: 'MIDI input', midiOut: 'MIDI output', channel: 'Channel', midiInit: 'MIDI initialising…',
      midiNone: 'No MIDI port found', midiDenied: 'MIDI access denied: ', midiOk: (i, o) => `${i} input(s), ${o} output(s)`,
      follow: 'Send a Program Change on click', followTitle: 'Clicking a preset in the list loads it on the synth (Program Change).',
      patches: 'Presets',
      btnRead: 'Read the 32 presets from the synth', btnReadTitle: 'Sends a Program Change then a preset request for each of the 32 presets (nothing is written to the synth). Close SynthTribe and other MIDI software first.',
      btnReadStop: 'Stop reading',
      btnImport: 'Import a .syx file…', btnImportTitle: 'Reads a SysEx file: one preset (SynthTribe) or all 32 presets ("Prog Bulk SysEx Send").',
      bulkHint: 'Tip: the synth menu "Prog Bulk SysEx Send" sends all 32 presets at once; the editor receives them directly.',
      reading: (n, t) => `Reading preset ${n}/${t}…`, readDone: (n, bad) => `${n} preset(s) read` + (bad ? ` — ${bad} without reply or bad checksum` : ''),
      readNoOut: "Choose the synth's MIDI output and input.", readCancel: 'Reading interrupted.',
      imported: n => `${n} preset(s) imported`, importNone: 'No Pro VS SysEx message recognised in this file.', badSum: ' (bad checksum)',
      importConfirm: 'The presets currently in the list will be replaced. Continue?',
      storeState: (n, p) => `${n} preset(s) stored — ${p}`, browser: 'Browser mode: nothing is stored.', saveFail: e => 'Save failed: ' + e,
      search: 'Search…', empty: 'No preset. Read the presets from the synth or import a .syx file.',
      tabEdit: 'Edit', tabDiag: 'Calibration / diagnostics',
      edName: 'Name (9 characters)', edLive: 'Send changes to the synth live (CC)', edLiveHint: 'Each changed setting sends its CC: you hear it immediately. To keep the sound on the synth, SAVE the preset (Write) on the synth.',
      edSendAll: 'Send the whole preset to the synth (CC)', edRevert: 'Undo my changes', edExport1: 'Export this preset (.syx)', edExportAll: 'Export the 32 presets (.syx)',
      edNote: 'Changes are kept in the editor (JSON) and read by the Max for Live device. Fine A-D, the selected effect, modulation and portamento cannot be read from the preset: not editable here.',
      edFx: 'Effect family (read-only)', edFxOld: 'Chorus / Ensemble / Reverb', edFxNew: 'Flanger / Phaser / Tape Echo / Drive',
      gOsc: 'Oscillators', gFilter: 'Filter', gFenv: 'Filter envelope', gAenv: 'Amp envelope', gLfo1: 'LFO 1', gLfo2: 'LFO 2', gFx: 'Effect', edited: 'edited',
      patchNo: n => `Preset ${n}`, nameLabel: 'Preset name',
      waves: 'Waveforms (bytes 0-3, verified)', wave: 'Wave', raw: 'Preset bytes (hex, 0-63)',
      rawHint: 'Bytes 0-3: waveforms; 55-63: name; the others are not decoded yet.',
      diag: 'Diagnostic: which byte changes?', diagHint: 'Turn a knob on the synth (or send a CC), then click "Re-read active preset": the bytes that changed since the previous read are shown. This is how the preset will be decoded.',
      lotTitle: 'Batch calibration (0-99 parameters)', lotHint: 'Faster: set ALL listed parameters to their « Batch A » value (the synth display shows them), save the preset once, click « Read batch A ». Repeat with « Batch B ». The editor finds each parameter\'s byte. Use a throwaway preset.', lotNone: 'No 0-99 parameter left to calibrate.', lotOf: (n, t) => `Batch ${n}/${t} (the next ones will follow)`, lotA: 'Batch A', lotB: 'Batch B', lotReadA: 'Read batch A (saved values)', lotReadB: 'Read batch B (saved values)', lotFail: s => `Unresolved (redo one by one or check the value set): ${s}`,
      optTitle: 'Choice parameters (LFO waves, effect)', optHint: 'One read per option: pick the option on the synth, SAVE the preset, click the option button. The bytes (#) and bits (mask) that change appear after 2 options are read. Do not touch anything else during the series.', optRead: l => `Read: ${l} (saved)`, optOverlap: s => `Warning: bits overlap (${s}): an option may have been misread.`,
      calTitle: 'Manual CC calibration', calHint: 'The synth only returns the SAVED preset. For each parameter: set the knob on the synth, SAVE the preset (Write), then click the « Read » button. The editor compares the reads and records the byte that changes. Use a throwaway preset.', wizMin: n => `Read: ${n} at minimum (saved)`, wizMax: n => `Read: ${n} at maximum (saved)`, wizMid: n => `Read: ${n} at middle (optional)`, wizOk: s => `Byte(s) following this parameter: ${s}`, wizNone: 'No byte changed: was the preset saved after each setting?', calNone: 'no byte',
      btnActive: 'Re-read active preset', btnSendPC: 'Send the Program Change', diffNone: 'No byte changed since the previous read.',
      diffTitle: n => `${n} byte(s) changed:`, noReply: 'No reply from the synth (close SynthTribe / other MIDI software).',
      lastIn: x => 'Received: ' + x, lastOut: x => 'Sent: ' + x, sysexIn: (k, ok) => (k === 'bulk' ? '32 presets (Prog Bulk SysEx)' : 'preset (SysEx)') + (ok ? '' : ' — bad checksum')
    }
  };
  const subs = [];
  root.I18N = {
    lang: () => lang, M: () => T[lang], onChange: f => subs.push(f),
    setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch (e) {} subs.forEach(f => f()); },
    apply() {
      const M = T[lang]; document.documentElement.lang = lang;
      for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = M[e.dataset.i18n];
      for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = M[e.dataset.i18nTitle];
      for (const e of document.querySelectorAll('[data-i18n-ph]')) e.placeholder = M[e.dataset.i18nPh];
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);

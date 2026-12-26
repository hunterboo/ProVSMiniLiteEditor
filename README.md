# ProVS Mini Editor Lite

Lecteur de presets et outil de diagnostic MIDI pour le **Behringer Pro VS Mini** (Electron, Windows). Il récupère les 32 presets du synthé par SysEx et les mémorise dans un fichier JSON destiné au futur device Max for Live.

## Ce qui est vérifié (firmware 2.0.3)
- Un preset = message SysEx `F0 00 20 32 00 01 33 17 …` (75 octets), obtenu en envoyant `F0 00 20 32 00 01 33 00 00 F7` (demande du preset actif, observée avec SynthTribe).
- Le synthé ne renvoie que le preset **actif** : l'éditeur envoie donc un Program Change (0–31) puis la demande, pour chacun des 32 presets.
- Le menu du synthé « Prog Bulk SysEx Send » envoie les 32 presets d'un coup (`… 33 12 …`, 2058 octets) : l'éditeur les reçoit directement, ou lit un fichier `.syx`.
- Checksum : `(128 − somme(octets de données) mod 128) mod 128`.
- Preset = 64 octets : 0–3 formes d'onde A–D, 55–63 nom (9 caractères). Les octets 4–54 ne sont **pas encore décodés** : le panneau « Diagnostic » aide à les identifier (relire le preset actif après avoir tourné un potard et voir quel octet change).

## Utilisation
1. Fermer SynthTribe et tout autre logiciel MIDI (un port MIDI n'appartient qu'à une application à la fois).
2. Choisir l'entrée et la sortie « Pro VS Mini », puis « Lire les 32 presets du synthé ».

Les données sont stockées dans `%APPDATA%/ProVS Mini Editor Lite/ProVSPresets.json`. Les presets Behringer ne sont pas inclus dans ce dépôt.

## Calibration des CC (v0.2.0)
Le panneau « Calibration des CC » envoie chacun des 35 CC de la table MIDI du Pro VS Mini (midi.guide) à plusieurs valeurs, relit le preset actif après chaque envoi et note les octets du preset (#) qui varient, avec leurs valeurs. Résultat enregistré dans `ProVSPresets.json` (clé `calib`). **Modifie le preset actif du synthé** (non sauvegardé ; le Program Change final le recharge) : utiliser un preset sans importance. « Sonder ce CC » ne teste qu'un seul CC.

## Développement
`npm install && npm start` · `node tools/selftest.js [fichier.syx]` · `python3 tools/test_ui.py` (Playwright) · build Windows : `python3 build_win.py`.

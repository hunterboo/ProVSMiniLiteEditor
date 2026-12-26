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

## Calibration manuelle des CC (v0.3.0)
Vérifié sur le synthé : il applique les CC reçus, mais la demande « preset actif » ne renvoie que le preset **enregistré** (ni un CC ni un potard ne modifient cette lecture). Le panneau « Calibration manuelle » guide donc, paramètre par paramètre : régler le potard sur le synthé, **enregistrer** le preset (Write), cliquer « Lire » (minimum, maximum, milieu facultatif). L'éditeur compare les lectures, note l'octet (#) qui change et ses valeurs, et l'enregistre dans `ProVSPresets.json` (clé `calib`). Utiliser un preset sans importance.

### Calibration par lot (v0.4.0)
Pour les paramètres 0-99, l'éditeur propose des lots de 8 : régler tous les paramètres du lot sur les valeurs « Lot A », **enregistrer une fois**, lire ; recommencer avec « Lot B ». Un octet est attribué à un paramètre s'il vaut la valeur A dans la lecture A **et** la valeur B dans la lecture B. Résultats mesurés jusqu'ici : cutoff #12, résonance #13, **enveloppe de filtre A/D/S/R #14-17**, **enveloppe d'ampli A/D/(S)/R #18-19-(20)-21**, quantité d'enveloppe de filtre #22 (0-99), LFO1 rate #49, LFO1 amount #50, LFO2 rate #51, LFO2 amount #52, FX rate #53, FX depth #54, LFO1 wave #48 (bits 0-2 : Triangle 0, Square 1, Sawtooth 2, Ramp 3, S&H 4). Les premières mesures avaient les deux enveloppes inversées : l'éditeur les reclasse par octet au chargement. Amp Sustain (#20) reste à mesurer ; les presets ORGAN et PIPE ORGA (sustain 99 à #20) le confirment indirectement.

### Paramètres à choix (v0.5.0)
Formes d'onde des LFO (Triangle, Square, Sawtooth, Ramp, S&H) et moteur d'effet (Chorus, Ensemble, Reverb, Flanger, Phaser, TapeEcho, Drive, dans l'ordre du potard) : une lecture par option ; l'éditeur calcule les octets et les **bits (masque)** qui changent. Mesure en cours : ces trois paramètres partagent l'octet #48 (champ de bits). Addendum firmware 3.0.0 (manuel Behringer) : **CC 110** choisit l'un des 7 effets (0-18 chorus, 19-36 ensemble, 37-54 reverb, 55-73 flanger, 74-91 phaser, 92-109 tape echo, 110-127 drive) ; CC 9 = les 3 effets d'origine (0-41 / 42-83 / 84-127) ; CC 92 = 1er potard d'effet (rate, time, speed ou tone), CC 91 = 2e potard (depth, echo level ou drive), 0-127. Les valeurs reçues par MIDI n'ouvrent pas de pop-up sur l'écran. Le firmware 3.0.0 ajoute aussi un mode FM (mode et profondeur 0-31 enregistrés avec le preset), sans CC documenté. Les mesures min/max faites avant sont ignorées pour ces paramètres.

### Mesures à vérifier / refaire (liste de tests pour l'éditeur final)
- **Enveloppes** : les deux enveloppes avaient été inversées lors des mesures (filtre = #14-17, ampli = #18-21) ; corrigé au chargement. **Amp S (CC 83) = #20** à mesurer.
- **Fine D (CC 114)** : un octet parasite (#50 = LFO1 amount) est apparu pendant la mesure ; garder #10. **FX rate (CC 92)** : #54 parasite (= FX depth) ; garder #53.
- **« Coarse A à D » (CC 115 à 118)** : mesure invalide (c'étaient les formes d'onde, octets #0 à #3). Aucun réglage de coarse propre à chaque oscillateur trouvé : les octets #4/#6/#8/#10 (0-24 demi-tons) sont la fréquence d'oscillateur, #5/#7/#9/#11 (0-24 aussi) le réglage fin à mesurer.
- **Retirés de l'éditeur** : CC 56 (destination LFO1) et CC 1 (modulation) n'existent pas en réglage du synthé ; CC 5 (portamento) n'est pas enregistré dans le preset (aucun octet ne change). Le device pourra les envoyer mais pas les initialiser.
- **Échelle des CC** (convention du device Max existant) : CC 0-127 ↔ affichage 0-99 ; fréquence d'oscillateur : CC 0-127 ↔ 0-24 demi-tons. À vérifier à l'oreille.
- **Fine A à D (CC 111-114)** : octets probables #5, #7, #9, #11 (0-24 ?), à mesurer. Les anciennes mesures « Fine » (octets #4/#6/#8/#10) sont migrées vers Freq A à D = CC 115-118 (à vérifier).

## Développement
`npm install && npm start` · `node tools/selftest.js [fichier.syx]` · `python3 tools/test_ui.py` (Playwright) · build Windows : `python3 build_win.py`.

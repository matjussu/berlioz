# CONCEPTION - Editeur Markdown lot 2 : edition WYSIWYG + sauvegarde

Phase 0 analyse-d'abord (ordre `2026-09-06-1233-claudette-editeur-md-lot2-phase0`,
cadrage Matteo 06/09 12h13-12h30). AUCUN code produit : bancs jetables hors `src/`
(`plate-edition-gate/`, `watch-gate/`), traces commitees sous `docs/mesures/lot2-phase0/`.
Base `origin/main` 3f06ba6 (lot 1 clos, 1d non deploye). Regles 11/13 tenues :
chaque affirmation porteuse cite sa mesure ; ce qui n'est pas mesure est ecrit tel quel.

Lot 1 rappel : `docs/CONCEPTION-editeur-md-review.md`. Socle deja pose et reutilise
ici : split-off frontmatter + `reattachFrontmatter` (1a), verbe `project.asset.read`
(1a), diff jsdiff (1c/1d).

---

## 1. MESURE 1 - round-trip Plate en config EDITION (verdict : PROCEDER, garde obligatoire)

**Ce que le lot 1 laissait ouvert** (BACKLOG 0-quaterdecies, l.1506) : le round-trip
Phase 0 lot 1 avait ete mesure avec l'**indent-list**, alors que le lecteur 1a a
finalement rendu en **list-classic**. Le 23/24 idempotent n'etait donc pas
transferable a l'edition. Cette mesure re-fait le round-trip avec la config
d'EDITION exacte.

**Config mesuree** = plugins du lecteur `DocumentView.tsx:140-154` en base headless
(`createSlateEditor`, platejs 53.3.11) : `BaseBasicBlocksPlugin`, `BaseBasicMarksPlugin`,
`BaseTable*` (table/row/cell/header), `BaseLinkPlugin`, **list-classic**
(`BaseBulletedListPlugin`, `BaseNumberedListPlugin`, `BaseListItemPlugin`,
`BaseListItemContentPlugin`), `BaseCodeBlockPlugin`/`BaseCodeLinePlugin`,
`MarkdownPlugin.configure({ remarkPlugins: [remarkGfm] })`. Exports verifies sur la
source INSTALLEE (`plate-edition-gate/probe.mjs`), pas sur des noms de doc.

**Corpus** : 24 `.md` reels re-selectionnes (14 zone projets, 10 zone vault),
couverture tables(19)/code(18)/frontmatter(15)/callouts(10)/wikilinks(13)/HTML brut(14).
La zone projets porte le vrai cible d'edition ; le vault apporte les cas durs Obsidian.
Manifeste `docs/mesures/lot2-phase0/corpus-manifest.json` (chemin source + sha256, sans
copie de contenu). **Ecart, cf S8** : le corpus lot 1 (`plate-gate/`) n'a jamais ete
commite, il est irrecuperable ; ce corpus est equivalent-par-methode, pas identique.

**Resultats** (`docs/mesures/lot2-phase0/mesure1-roundtrip-metrics.json`, banc `plate-edition-gate/measure1.mjs`) :

| Mesure | Resultat |
|---|---|
| Deserialize+serialize qui plante (throw) | 0 / 24 |
| Idempotence chaine (r2 == r1) | 22 / 24. Les 2 non-idempotents (`06-README`, `17-MOC_Projets`) ont perte de texte = 0 : reformatage seul, pas de perte. |
| Fidelite TEXTE PLAT, zero perte | 21 / 24 |
| Fichiers avec perte de texte reelle | 3 / 24 (`03-STRATEGIE` 3,42 %, `09-audit` 2,78 %, `13-LLM_Final` 0,75 %) ; max 3,42 %. Tous zone projets, 0/10 vault. |
| Cause racine unique de la perte | **fence de code IMBRIQUE dans un item de liste** : le contenu du fence indente est perdu. |
| Egalite octet a octet | 0 / 24 (attendu : un serialiseur reformate toujours) |
| Frontmatter re-attache octet pour octet | 15 / 15 (split-off) |
| Tableaux (nombre de separateurs) | 24 / 24, aucun drift |
| Callouts Obsidian | normalises en blockquote (le `[!type]` tombe), mais le TEXTE survit (perte plain-text = 0 sur les docs vault). Caveat documente, hors perimetre produit. |

**Instrument valide avant de conclure (regle 13).** Premiere passe de la metrique de
perte : 4,08 %, en comptant les mots du markdown BRUT. Faux : l'echappement `a\_b`
casse la tokenisation (`a` + `_b`) et fabrique une fausse perte sur les docs pleins de
`snake_case`. Le lot 1 notait deja son residu comme "fragments d'URL/code inline",
meme artefact. Corrige : la perte se mesure sur le TEXTE PLAT rendu (contenu des
noeuds), qui est exactement ce que le garde de fidelite du design compare. Apres
correction : 3,42 %, et la perte residuelle est REELLE (repro ci-dessous).

**Cause prouvee, pas supposee (regle 9).** `plate-edition-gate/repro-fence-in-list.mjs`,
entree minimale :
```
1. Item avec un bloc de code fence indente :
   ```
   CONTENU_INTERNE_MIAGE
   ```
2. Item suivant
```
Sortie : les deux items restent, `CONTENU_INTERNE_MIAGE` a DISPARU
(`preserve=false`). Un simple paragraphe indente sous une liste, lui, round-trip
sans perte (teste). C'est bien le fence-DANS-liste, coin CommonMark connu, pas le
nesting generique.

**Verdict : PROCEDER, sans plan B pour demarrer.** La perte n'est jamais silencieuse
si le **garde de fidelite** (S5) existe : il detecte la perte et BLOQUE la sauvegarde,
Matteo garde sa version. La mesure ne bloque pas le lot 2, elle en VALIDE la piece
maitresse et en donne le taux de declenchement reel (~1 doc sur 8 ici, tous des
docs dev denses ; 0 sur les docs vault). Deux consequences dures pour la conception :
1. Le garde DOIT comparer le TEXTE PLAT, pas le markdown brut (sinon l'echappement et
   le reformatage produisent des faux blocages - les deux metriques ci-dessus le prouvent).
2. **Plan B chiffre** (raffinement, pas bloqueur) : un doc fence-in-list ne pourra
   JAMAIS etre sauve sans perte -> detecter le motif a l'OUVERTURE (un round-trip, cout
   mesure negligeable pour ces tailles) et ouvrir en LECTURE SEULE avec message clair,
   plutot que laisser Matteo taper puis bloquer au save. Occurrence mesuree : 3/14 docs
   projets (21 %).

---

## 2. MESURE 2 - fs.watch natif sur CE WSL (banc `watch-gate/fswatch.mjs`)

Node v22.22.1, `linux 6.6.87.2-microsoft-standard-WSL2`. Dossier de TEST jetable
(`os.tmpdir()`), JAMAIS un projet servi. Trace `docs/mesures/lot2-phase0/mesure2-fswatch.json`.

| Mesure | Resultat |
|---|---|
| `fs.watch(dir, {recursive:true})` supporte | **OUI** sur ce WSL. Evenement en profondeur vu (`a/b/nested.md`). Historiquement absent sur Linux, present ici (Node 20+). Mesure, pas suppose. |
| writeFile (creation / ecrasement) | `rename` a la creation puis `change` a l'ecrasement. La cible recoit bien un evenement. |
| Ecriture ATOMIQUE temp+rename | La cible `doc.md` recoit **exactement 1** `rename` propre. Le temp `.doc.md.tmp-*` genere 3 evenements de bruit -> **filtrer les temp** a la reception (ils sont `.`-prefixes, deja hors scan). |
| Rafale (5 ecritures rapides) | 2 evenements recus (offsets ~4 ms). Un debounce 300 ms/chemin ramene une rafale a 1 evenement effectif. |
| Cout | 200 watchers poses en 2 ms, +128 Ko RSS, 0,64 Ko/watcher. Un watcher unique (le dossier du document ouvert) suffit -> cout negligeable. |
| Exclusions | Le recursif FIRE sur `node_modules` et `.git`. Donc filtrage du chemin OBLIGATOIRE a la reception (reutiliser `scan.dossierExclu` + `estDocument`). |

**CORRECTION mesuree au lot 2a (2026-09-06, regle 13 : le reel a trouve la jonction).**
La mesure ci-dessus testait le recursif sur des ecritures ISOLEES. La SEQUENCE reelle le
dement (`docs/mesures/lot2-phase0/diag-rename.mjs`) : **un `fs.watch` RECURSIF cesse de voir
un fichier apres qu'il a ete remplace par un `rename`** (delta 0 sur toute ecriture suivante).
Or l'ecriture de Berlioz EST un temp+rename : un watcher recursif serait donc aveugle a toute
ecriture EXTERNE apres la premiere sauvegarde de Berlioz - exactement le cas conflit qu'il doit
detecter. Un `fs.watch` NON-RECURSIF sur le DOSSIER survit au remplacement d'inode
(`diag-nonrecursive.mjs` : 1 evenement par ecriture, in-place comme rename). **Decision : on
surveille le DOSSIER du document ouvert en NON-recursif** (le contrat porte deja le `path`), et
on n'emet que pour ce fichier. La detection de conflit porte sur le document ouvert, pas sur
tout le projet (le grain projet reste `project.changed`). Consequence bonus : plus de recursion,
donc plus de filtrage node_modules/.git a faire.

**Non mesure (regle 13, dit tel quel)** : comportement sur FS reseau ; sous tres haute
churn (milliers de fichiers) ; **franchissement WSL/Windows** (un editeur Windows
ecrivant un chemin `\\wsl$` -> pas garanti de remonter en inotify). Le cas produit reel
est "un autre agent WSL ecrit" = meme domaine inotify, couvert. La fiabilite du champ
`filename` est presente ici mais non garantie universellement.

---

## 3. CONTRAT D'INTERFACE (re-valide sur le code a 3f06ba6, ecarts en S8)

Points d'accroche verifies au reel :
- `project.asset.read` : `supervisor.mjs:4371` -> `readAsset(WORKSPACE, slug, path)`
  (`projects/preview.mjs:98`). Garde = `estAssetScanne(racine, abs)` (`projects/scan.mjs:243`) :
  regles de chemin (sous racine, hors dossier exclu, extension document) + `lstat isFile`
  (refuse lien symbolique, dossier, disparu). Cas gracieux introuvable. Falsif existante
  `asset-read-unguarded` (`sabotage.mjs:205`).
- `racineProjet` (`projects/model.mjs:54`) developpe `~/`. `readProject` (`model.mjs:129`).
- Emission d'evenement : `write({ event, params })` (`supervisor.mjs:141`, writer stdout),
  ex. `write({ event: "supervisor.ready", ... })` (`:5080`).
- Type `HostEvent` : union `{event, params}` (`src/lib/agentHost.ts:688`). Existe deja
  `project.changed { slug }` (l.817, rafraichit le tableau de bord) - DISTINCT du
  `project.asset.changed` demande (granularite document, porte path+hash+origine). Le
  pont de dev rejoue `supervisor.ready` (`dev-bridge.mjs`), pattern a suivre.

Le contrat de l'ordre est VALIDE, avec une PRECISION (amendement revue Jarvis 06/09) :
`project.asset.write({ slug, path, text, baseHash }) -> { ok:true, hash } | { ok:false, conflict:true, current, hash } | throw (garde)`.
**`baseHash` est OBLIGATOIRE** : une chaine non vide, sinon refus "empreinte de base manquante".
Sans base on ne peut pas detecter un conflit ; ecrire quand meme ecraserait en aveugle (le seul
appelant sans base serait un bug front ; "Garder ma version" repasse le hash du disque renvoye
par le conflit, donc non impacte). Fenetre TOCTOU ASSUMEE et documentee : entre le readFileSync de
verif et le renameSync il y a le writeFileSync(tmp), fenetre bornee inherente a un FS sans verrou -
non fermable sans verrou (le watcher rattrape l'externe, la sauvegarde suivante conflite).
`project.asset.changed { slug, path, hash, origine }`. Un seul AJOUT additif requis :
`read` renvoie aussi `hash` (S4).

---

## 4. CONCEPTION MOTEUR (lot 2a)

**Empreinte.** `sha256` hex du buffer BRUT (pas sha1 : cout negligeable a ces tailles,
zero ambiguite de collision). UNE fonction partagee par read + write + watcher, sinon
divergence possible entre le hash lu et le hash compare.

**Verbe `project.asset.write` -> `writeAsset(WORKSPACE, slug, path, text, baseHash)`**
(nouveau `projects/write.mjs`, meme forme que `readAsset`) :
1. `racine = racineProjet(readProject(...))` ; `abs = path.resolve(path)`. Identique a read.
2. **Garde REUTILISEE telle quelle** : `if (!estAssetScanne(racine, abs) && !sabotaged("asset-write-unguarded")) throw`. Nouveau levier `asset-write-unguarded`, miroir exact de `asset-read-unguarded`. Restreindre en plus aux types texte (md/txt) : editer un binaire n'a pas de sens.
3. **Conflit** : `current = fs.readFileSync(abs)` ; `h = sha256(current)`. Si `baseHash && baseHash !== h` -> `return { ok:false, conflict:true, current: current.toString("utf8"), hash: h }`. AUCUNE ecriture.
4. **Ecriture atomique** : `tmp = dir + "/." + base + ".tmp-" + pid + "-" + Date.now()` (dans le MEME dossier -> rename atomique ; `.`-prefixe -> hors scan) ; `writeFileSync(tmp, text)` puis `renameSync(tmp, abs)`. `newHash = sha256(Buffer.from(text))`.
5. `berliozWrites.set(abs, newHash)` (pour l'origine, S4-evenement). `return { ok:true, hash: newHash }`.

Le verbe write **n'emet PAS** l'evenement : la verite est le systeme de fichiers, une
seule source. Sa propre ecriture sera vue par le watcher et etiquetee "berlioz".

**Extension additive de `readAsset`** : ajouter `hash: sha256(buffer)` au retour `mode:"text"`.
Additif (champ en plus), les appelants 1a/1c/1d inchanges. Donne le `baseHash` a
l'ouverture.

**Evenement `project.asset.changed` via fs.watch** (livre 2a, `projects/watch.mjs`) :
- `fs.watch(dirname(cheminOuvert))` NON-recursif, arme pendant qu'un document est ouvert
  (correction S2 : le recursif meurt apres le temp+rename). Valide a l'arm que le chemin est
  un asset du projet (`estAssetScanne`).
- A la reception : on n'emet QUE pour le fichier ouvert (`filename === basename`). DEBOUNCE
  300 ms. Pas de filtrage node_modules/.git a faire (dossier unique, non-recursif) ; le temp
  `.`-prefixe de l'ecriture n'est pas le fichier ouvert, donc ignore de fait.
- Au tir debounce : lire le fichier, `h = empreinte(buf)` ; `origine = (h === berliozWrites.get(cible)) ? "berlioz" : "externe"` ; `emit({ slug, path:cible, hash:h, origine })`.
- Ajout additif a `HostEvent` (`agentHost.ts`) : `| { event:"project.asset.changed"; params:{ slug; path; hash; origine:"berlioz"|"externe" } }`. Le pont de dev forwarde deja tout evenement au client (`dev-bridge.mjs:64`, pas d'allowlist) - l'evenement transite sans changement de pont.

**Souscription : je tranche pour le VERBE EXPLICITE `project.asset.watch({ slug, path, on })`**
(pas l'activation implicite sur read). Raison : `read` sert aussi l'apercu, le diff, des
contextes hors edition ; une activation implicite + expiration par minuterie est
exactement le motif "un etat qui survit a son evenement" (memoire
`feedback_state_outliving_its_event`). Le verbe explicite lie le cycle de vie aux vrais
evenements ouvrir/fermer du document. **DEUX declencheurs de liberation** (regle du
double-relais) : `on:false` explicite ET auto-desarmement a la deconnexion du client
(fermeture fenetre Tauri / pont de dev) pour ne pas laisser un watcher orphelin. Un seul
watcher a la fois (le document ouvert).

---

## 5. CONCEPTION FRONT (lots 2b + 2c)

**Mode Edition (2b).** Bouton "Modifier" -> le meme `PlateContent` passe editable
(`readOnly=false`), meme jeu de plugins (list-classic). Barre d'outils MINIMALE : titre
(H1-H3), gras, italique, liste, code, lien, tableau. Indicateur "Modifie, non enregistre"
(drapeau dirty sur onChange). Enregistrer + **Ctrl+S** (keydown, `preventDefault`).
Confirmations : quitter l'edition avec modifs / fermer avec modifs / passer en Edition
avec remarques non envoyees (Q4). Frontmatter invisible (deja split-off a l'ouverture),
`reattachFrontmatter` verbatim avant l'appel write.

**Garde de fidelite (2b, piece maitresse - la mesure S1 le dicte).** AVANT `project.asset.write` :
serialiser la valeur editeur -> body markdown ; re-deserialiser par LE MEME pipeline ;
comparer le TEXTE PLAT re-lu au texte plat a l'ecran. Different (contenu perdu) ->
sauvegarde BLOQUEE, message nommant la cause probable ("une structure de ce document ne
peut pas etre reecrite sans perte, probablement un bloc de code dans une liste"). Compare
le TEXTE PLAT, JAMAIS le markdown brut (sinon faux blocages, S1). Raffinement plan B : le
MEME controle a l'ouverture -> si perte, ouvrir en lecture seule (pas de bouton Modifier)
avec le message.

**Bandeau conflit (2c).** En edition, un `project.asset.changed` origine "externe" sur le
chemin ouvert -> bandeau NON bloquant "Un agent a modifie ce fichier pendant ton edition".
Les evenements origine "berlioz" (sa propre sauvegarde) sont ignores.

**Ecran de conflit au save (2c).** `write` renvoie `{ ok:false, conflict:true, current }`
(baseHash perime) -> diff base vs disque (`current`) avec le jsdiff de 1c/1d. Deux choix
APRES confirmation : "Garder ma version" (re-write avec `baseHash = hash` du disque, donc
ecrase) / "Reprendre la version du disque" (remplace l'editeur par `current`). Le texte de
Matteo reste EN MEMOIRE tant qu'aucun choix (pas de brouillon auto au lot 2, Q2).

**Retrait du polling 1d (2c).** Le polling FRONT `project.asset.read` toutes les 2,5 s (1d)
est REMPLACE par l'evenement `project.asset.changed`. Bouton manuel "Voir les changements"
CONSERVE en secours + message clair si la surveillance est indisponible (verbe watch en
echec / deconnecte) -> repli sur le manuel. Dette de conception du 1d (BACKLOG) soldee.

---

## 6. FALSIFICATION (regle 9) - par surface, implementee dans les lots de code

1. **Chemin hors projet -> write refuse.** Levier `asset-write-unguarded` : sous lui un `.md`
   hors racine devient inscriptible -> la garde doit rougir. (moteur, 2a)
2. **Fichier change entre lecture et save -> refus avec `current`.** Vecteur : ecrire le
   disque apres le read, tenter write baseHash perime -> attend `{ok:false,conflict,current}`. (2a)
3. **Perte simulee au serialiseur -> save bloquee.** Vecteur : doc fence-in-list (perte
   reelle, S1) -> le garde de fidelite BLOQUE ; temoin : desarmer le garde le rend vert
   alors que du texte est perdu -> il doit rougir. (2b)
4. **Ecriture propre (Berlioz) -> aucun evenement "externe".** write via le verbe ->
   `project.asset.changed` origine "berlioz", jamais "externe" (temoin horodate). (2a)
5. **Ecriture d'un agent (writeFile externe) -> evenement origine "externe" < 1 s** (temoin
   horodate). Falsif : si le watcher ne compare pas le hash, tout passe "berlioz" -> un vrai
   externe manquerait le bandeau. (2a)
6. **Kill entre temp et rename -> ancien fichier intact.** Levier qui throw APRES
   `writeFile(temp)` AVANT `rename` -> la cible garde son contenu, seul un orphelin temp
   reste. (2a)
7. **Frontmatter octet pour octet** : reutilise la partition de test 1a (`reattachFrontmatter`). (2b)
8. **Texte de Matteo en memoire apres refus** : assertion DOM, apres `{ok:false,conflict}`
   l'editeur porte le texte de Matteo, pas celui du disque, tant qu'aucun choix. (2c)

Interdits (regle 9) : pas de sabotage artificiel ; le garde de fidelite (3) se falsifie par
un VRAI doc a perte (fence-in-list), pas par un faux levier de perte.

---

## 7. DECOUPAGE PROPOSE (recettes intermediaires)

- **2a MOTEUR** (front intact, polling 1d encore en place) : verbe `write` (garde+conflit+
  atomicite+empreinte), `read` etendu au hash, evenement `project.asset.changed` (fs.watch
  + debounce + origine + filtrage), verbe `watch` (arm/disarm + backstop deconnexion),
  `HostEvent` additif, levier `asset-write-unguarded`. Falsifs 1,2,4,5,6. **Recette** : les 4
  vecteurs partages de l'ordre verts (bon baseHash -> ok+event berlioz ; baseHash perime ->
  conflict+current ; `../x.md` -> refus ; writeFile externe -> event externe < 1 s).
  Deployable seul sur GO Matteo (intermediaire).
- **2b EDITION** : mode Edition (toggle, toolbar, Ctrl+S, dirty, confirmations), garde de
  fidelite (texte plat + pre-flight lecture seule sur fence-in-list), `reattachFrontmatter`
  au save. Falsifs 3,7,8-partiel. **Recette** : editer un doc simple -> save -> disque change
  + event berlioz ignore ; doc fence-in-list -> lecture seule OU save bloque, message clair.
  verify-kit v2.
- **2c CONFLIT + retrait polling** : bandeau externe non bloquant, ecran conflit (diff
  base/disque, 2 choix, texte conserve), retrait polling 1d (remplace par l'evenement),
  bouton manuel en secours + message si surveillance indisponible. Falsif 8. **Recette** :
  2 ecrivains -> bandeau -> save -> conflit -> 2 choix. verify-kit v2 + regressions 1a-1d vertes.
- **Deploy** : groupe 1d + 2a-2c a la fin, OU intermediaire apres 2a sur GO Matteo (a trancher).
- **verify-kit v2** prevu pour 2a (harness moteur, vecteurs partages), 2b et 2c (browser mode),
  PAS pour la Phase 0 elle-meme.

---

## 8. ECARTS SIGNALES (avant de coder) + QUESTIONS OUVERTES

**Ecarts :**
1. **Corpus lot 1 irrecuperable** : `plate-gate/` jamais commite (verifie : absent de
   l'historique et du FS). Re-selection equivalente-par-methode, manifeste sha256 COMMIS
   cette fois (`docs/mesures/lot2-phase0/`) pour ne pas reperdre la trace. Consequence : 23/24
   (lot 1) et 22/24 (lot 2) ne sont PAS sur le meme corpus -> indicatifs, non comparables terme a terme.
2. **Perte de contenu reelle** (fence-in-list, 3/24) : PROCEDER quand meme (le garde protege),
   mais le garde DOIT comparer le texte plat, et plan B open-time recommande.
3. **Idempotence 22/24** (vs 23/24 lot 1) : config + corpus differents. Les 2 non-idempotents
   sont sans perte de texte. Save explicite -> churn borne (convergence 2 passes).
4. **Souscription** : je tranche pour le verbe explicite `watch`, pas l'implicite-sur-read
   (raison mesuree S4).
5. **fs.watch : le recursif MEURT apres un temp+rename** (mesure sequence 2a, correction S2) ->
   surveillance NON-recursive sur le dossier du document ouvert (survit au rename). Franchissement
   WSL/Windows NON mesure.

**Questions ouvertes pour Matteo :**
- Deploy : groupe 1d+2a-2c en fin, ou intermediaire apres 2a ?
- fence-in-list : lecture seule a l'ouverture (recommande, plus honnete UX) OU laisser taper
  puis bloquer au save ? Les deux protegent du contenu perdu.
- Barre d'outils : le set minimal (titre/gras/italique/liste/code/lien/tableau) suffit-il ?

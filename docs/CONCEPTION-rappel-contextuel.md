# Rappel contextuel : la note pertinente arrive au moment ou elle sert

Ordre du 2026-07-24, lot 1 sur 2. Design-first : ce document fige la
conception AVANT le build. Il separe ce qui est MESURE de ce qui est SUPPOSE,
et il porte les vecteurs de falsification exiges.

Revision du 24/07 apres retour de Jarvis. Trois changements de fond :

1. la sonde S1 a ete EXECUTEE - le declenchement du hook n'est plus une
   hypothese, il est mesure (verdict vert) ;
2. **un defaut reel du scoring, trouve et mesure par Jarvis, est corrige** :
   la premiere version scorait des notes entieres et laissait donc la note la
   plus longue du corpus gagner par accident. L'unite scoree devient le
   segment ;
3. la requete cesse d'etre le seul dernier message, sur une observation de
   Jarvis sur les formulations vagues.

Deux arbitrages de Jarvis sont integres : le lot 2 est le chemin d'ECRITURE
de la memoire (et non la reecriture des descriptions, qui est son travail a
lui, deja fait), et `PreToolUse` reste hors perimetre parce que l'hypothese
qui le motive n'est pas testee.

## Le manque

Un agent Roster recoit l'INDEX de sa memoire au demarrage
(`sidecar/src/memory/injection.mjs`, lot merge en 5ffcbaa). Il sait donc
qu'une note existe, et il peut l'ouvrir. Rien ne la lui apporte AU MOMENT ou
elle s'applique.

Ce trou n'est pas decouvert aujourd'hui : il est ecrit noir sur blanc a la fin
du lot precedent, `docs/CONCEPTION-memoire-agent.md`, section "Ce que cette
livraison ne prouve pas", premier point :

> Le rappel contextuel des `feedback_*` (le harnais remonte la note pertinente
> en cours de session) n'est PAS reproduit. Seul l'index est injecte. Un agent
> importe saura donc qu'une note existe et pourra l'ouvrir ; il ne la recevra
> pas spontanement au bon moment. A declarer tel quel, pas a laisser croire.

Le meme aveu est repete dans le module lui-meme (`injection.mjs:9-12`). Ce lot
ferme ce trou. Les deux commentaires devront etre corriges a la livraison :
laisser une limite declaree alors qu'elle est levee est le symetrique exact
d'une affirmation non etablie.

## Etat du terrain : ce qui est MESURE

Mesures faites le 24/07 sur ce depot, lecture seule.

| Fait | Trace |
|---|---|
| SDK reellement installe : `@anthropic-ai/claude-agent-sdk` 0.3.215 | `sidecar/node_modules/@anthropic-ai/claude-agent-sdk/package.json`. NOTE : le paquet n'est PAS resoluble depuis la racine du depot, seulement depuis `sidecar/`. C'est le decor a deux arbres qui avait deja mordu le 22/07 (`decor.mjs:11-15`). |
| `UserPromptSubmit` est un evenement de hook connu du SDK | `sdk.d.ts:797`, constante `HOOK_EVENTS` |
| L'entree du hook porte le TEXTE du tour | `sdk.d.ts:7004-7011`, `UserPromptSubmitHookInput.prompt: string` |
| La sortie du hook accepte `additionalContext` | `sdk.d.ts:7014-7021`, `UserPromptSubmitHookSpecificOutput.additionalContext?: string` |
| `PreToolUse` accepte AUSSI `additionalContext` | `sdk.d.ts:2228-2234`. Confirme le point de Jarvis. Hors perimetre de ce lot, voir "Ce que ce lot ne fait pas". |
| Le hook `PreToolUse` est deja cable et fonctionne en session reelle | `agent-child.mjs:189-258`, `buildSessionOptions.hooks`, mesure du 20/07 citee sur place |

### Mesures de Jarvis, citees comme siennes, avec leurs limites

Source : **mesure Jarvis, 24/07, N=30 situations sur 103 notes, etiquetage par
l'auteur des notes.** Recherche sur les seules descriptions, 53 % de rappel ;
en ajoutant le corps, 70 %. Apres reecriture des descriptions pour qu'elles
portent la SITUATION declenchante et non la regle, 25 % -> 50 % sur un jeu
tenu a l'ecart.

Limites que Jarvis pose lui-meme et que je reprends telles quelles : 30 cas
suffisent a decider d'une DIRECTION, pas a affirmer un TAUX ; et l'etiquetage
a ete fait par l'auteur des notes, en les connaissant - biais reduit (depart de
messages verbatim et de situations averees) mais non elimine.

Ces chiffres ne sont donc jamais cites ici comme reference. Ils fondent une
seule decision : **le corps entre dans le champ de recherche**, parce que
l'ecart 53 -> 70 va dans un sens net.

Une troisieme observation de Jarvis, qualitative celle-la, commande une
decision de conception a part entiere : ce qui echoue encore APRES reecriture,
ce sont les formulations **vagues et courtes** ("il ne repond plus, bizarre"
ne ramene pas la note sur les sessions muettes). Trop peu de mots pour
accrocher quoi que ce soit. Voir "La requete n'est pas le seul dernier
message".

## Sonde S1 : le declenchement, MESURE et non suppose

La question etait : **le hook `UserPromptSubmit` se declenche-t-il reellement,
a chaque tour, dans une session a ENTREE STREAMEE ?** Les types prouvent la
SURFACE de l'API, jamais le DECLENCHEMENT. Roster n'alimente pas une session
interactive : `agent-child.mjs:449` passe un generateur asynchrone et pousse
les tours par `enqueueUserText`. L'affirmer sans mesure aurait ete le defaut
de `baseline.mjs` reproduit a l'identique.

**Sonde `sidecar/probe-rappel-s1.mjs`, executee le 24/07, 1 session, 2 tours.**

Anti-tautologie : la sonde n'ecrit pas ses propres options de session, elle
appelle `buildSessionOptions` DE LA PRODUCTION et y greffe le hook mesure. Une
sonde qui reconstruirait le montage mesurerait sa reconstitution, pas Roster.
Un jeton aleatoire DIFFERENT PAR TOUR : sans cela, un jeton unique ne
distinguerait pas "le hook a repondu au tour 2" de "le modele se souvient du
tour 1".

| Question | Verdict mesure |
|---|---|
| Q1 un appel de hook par tour, entree streamee | **OUI** - 2 appels pour 2 tours |
| Q2 le champ `prompt` porte le texte du tour, y compris de forme BUS | **OUI** - 142 octets au tour 1, 368 au tour 2, texte retrouve dans les deux |
| Q3 `additionalContext` parvient au modele | **OUI** - chaque tour a rendu SON propre jeton (`S1-45AB3B6844` puis `S1-73CBBC0FEC`) |

**VERDICT S1 : VERT.** On construit sur le hook `UserPromptSubmit`. Le repli
sur `enqueueUserText` n'est pas construit et devient inutile ; il reste decrit
ici comme trace de la decision, avec sa contrepartie (le rappel deviendrait un
morceau du message utilisateur, donc cumulatif dans l'historique au lieu
d'etre attache au tour).

Deux releves annexes, dits sans conclusion :

- le champ `source` est **absent** des deux appels. Le SDK le declare
  "Anthropic-internal only while the field is trialed" (`sdk.d.ts:7007-7010`),
  ce qui est coherent. **Consequence de conception : ne rien construire qui
  dependrait de `source`.** On ne pourra pas distinguer un tour utilisateur
  d'un tour machine par ce champ.
- la persistance de `additionalContext` dans l'historique etait NON MESUREE au
  moment de S1, et declaree telle quelle. **Elle est MESUREE depuis** (voir
  "Persistance" ci-dessous) : elle persiste. Cette ligne ne doit donc plus etre
  citee comme une inconnue - une limite levee qui reste ecrite au present est
  une affirmation fausse en attente d'etre citee.

### Persistance : MESUREE, et elle change une borne

Observation faite **deux fois, sur deux runs e2e independants** (24/07), au
cout de zero session supplementaire : elle est greffee sur le vecteur e2e que
le lot exigeait de toute facon. L'idee vient de Jarvis.

Un SECOND jeton de la meme note, jamais prononce par l'agent avant, est demande
au tour 3 alors que l'anti-repetition retient la note - donc sans aucune
injection fraiche. Il est restitue. Le bloc pose au tour 1 est donc encore dans
le contexte.

Le protocole ecarte la confusion evidente : interroger sur le PREMIER jeton
n'aurait rien prouve, l'agent l'ayant prononce au tour 1, et l'on aurait mesure
l'historique de conversation. Le vecteur refuse aussi de conclure si la note a
ete re-rappelee au tour 3.

**Consequence** : le plafond d'octets est PAR TOUR ; il ne borne donc pas le
cout de contexte d'une session longue. Un plafond de SESSION reste a concevoir.
A dire "le cout du rappel est borne par tour, pas par session", jamais "le cout
du rappel est borne".

## Le moteur : selection lexicale deterministe

Module neuf `sidecar/src/memory/rappel.mjs`, fonctions PURES, aucune ecriture,
aucun appel modele. Testable a sec en totalite.

### Pourquoi lexical et pas semantique

Le determinisme n'est pas un confort ici, c'est une exigence structurelle. Nos
vecteurs de falsification exigent qu'un meme jeu d'entrees produise le meme
verdict a chaque rejeu. Un moteur d'embeddings rendrait les vecteurs
instables, et un vecteur instable finit toujours par etre desarme. Pas de
semantique dans ce lot.

### Champ de recherche

Trois champs par note, ponderes : `nom` (frontmatter `name`, sinon nom de
fichier), `description` (frontmatter), `corps`. Les poids par defaut
privilegient nom et description, le corps compte moins mais compte : c'est ce
que dit la mesure de Jarvis (53 -> 70).

Le corpus est le magasin memoire de l'agent, racine ET sous-magasins, via
`listNotes` deja exporte par `memory/diagnose.mjs:22`. `MEMORY.md` est EXCLU
du corpus : il est deja injecte en entier au demarrage, le rappeler serait du
doublon pur.

Le lecteur de note (`readNote`) existe dans `diagnose.mjs:37` mais n'est pas
exporte. Il sera exporte plutot que duplique : deux parseurs de frontmatter
qui derivent, c'est une divergence silencieuse en attente.

### Le defaut de longueur, mesure par Jarvis, et sa correction

La premiere version de ce document scorait une NOTE par la fraction du poids
IDF de la question qu'elle couvre. **Jarvis a mesure que cette formule est
cassee sur un corpus reel** : sur son vault, la note la plus longue fait
356 837 octets contre une mediane a 2 222, soit un rapport de **161**.

Son `agent_journal.md` contient a peu pres tout son vocabulaire de travail. Il
couvre donc une grande part du poids IDF de presque n'importe quelle question,
**par accident et non par pertinence**. Pire, mon plancher de masse absolue ne
l'arretait pas : il l'AIDAIT, puisque cette note est justement celle qui
couvre le plus de masse.

Diagnostic exact : en bornant le score dans [0,1] pour rendre le seuil
portable - ce qui reste le bon choix - j'avais retire la penalite de longueur
que BM25 apporte par construction. La ligne "normalise par la longueur du
champ" que portait la premiere version etait trop faible pour ca : une
normalisation de contribution ne compense pas un document qui contient
simplement TOUT.

**Correction : l'unite scoree n'est plus la note, c'est le SEGMENT.**

Le defaut n'etait pas dans la formule de couverture, il etait dans l'unite :
j'appliquais un ratio borne a un objet de taille non bornee. On borne l'objet.

- Chaque note est decoupee en segments a frontieres STRUCTURELLES (titres
  markdown, puis groupes de paragraphes), chacun plafonne en octets. Un
  segment qui deborde est reparti en morceaux consecutifs avec un paragraphe
  de recouvrement, pour qu'une regle a cheval sur une frontiere ne soit pas
  coupee en deux moities faibles.
- Le score d'un segment est la fraction du poids IDF de la question qu'il
  couvre - la formule d'origine, inchangee.
- Le score d'une note est celui de son MEILLEUR segment.

Ce qui change pour le journal de 356 Ko : il devient environ 200 segments, et
chacun doit couvrir la question PAR LUI-MEME. Sa taille cesse d'etre un
avantage. Ce qui change pour une note mediane de 2 Ko : rien, elle fait un ou
deux segments. **La correction est un no-op sur le cas courant et ne mord que
sur le cas pathologique** - c'est le signe qu'elle est au bon endroit.

Benefice non cherche mais reel : le segment est aussi ce qu'on INJECTE. Sans
lui, "injecter le corps de la note" etait irrealisable sur un journal de
356 Ko, et le plafond d'octets aurait ete creve par une seule note.

Options ecartees, et pourquoi :

- **Exclure les journaux du corpus** : liste noire par nom de fichier. Elle se
  perime en silence des qu'une note longue porte un autre nom, et un journal
  contient de vrais rappels. Refus.
- **Plafonner la contribution d'une note, ou diviser par log(longueur)** :
  reglage empirique dont la valeur juste n'est etablie par rien, donc
  infalsifiable. Refus.

### Score : couverture du poids informationnel de la question

- Tokenisation identique pour la question et les segments : minuscules,
  ponctuation retiree, jetons de moins de 3 caracteres ecartes, liste d'arret
  FR et EN.
- Poids d'un jeton : IDF calcule sur le corpus de notes de CET agent. Un terme
  present partout ne discrimine rien et pese quasi zero.
- Contribution d'un jeton present dans un segment : son IDF, sature (une
  occurrence suffit ; 40 occurrences ne valent pas 40 fois plus), pondere par
  le champ ou il apparait (`nom`, `description`, `corps`).
- Score = somme des contributions / masse IDF totale des jetons discriminants
  de la question. Borne dans [0,1] par construction.

Pourquoi pas un BM25 brut : un score BM25 n'est pas borne et depend du corpus,
donc aucun seuil absolu n'y est portable d'un agent a l'autre. Un seuil non
portable finit regle empiriquement sur un agent, puis faux sur tous les
autres, sans que rien ne le signale. La segmentation rend la penalite de
longueur inutile plutot que de la reintroduire.

### Le seuil, et pas un nombre fixe

Deux barrieres INDEPENDANTES. Une note doit franchir les deux.

1. **Fraction couverte >= SEUIL** (defaut 0.35, reglable par variable
   d'environnement). C'est "ce segment repond a une part reelle de la
   question".
2. **Masse IDF absolue couverte >= PLANCHER**. C'est "ce qu'il couvre pese
   quelque chose". Sans cette seconde barriere, une question d'un seul mot
   rare donnerait une fraction de 1.0 a n'importe quel segment contenant ce
   mot, y compris par accident.

Note sur la seconde barriere : appliquee a des NOTES entieres, elle aggravait
le defaut de longueur au lieu de le corriger (c'est le point de Jarvis). Sur
des SEGMENTS de taille bornee, elle retrouve son role : ecarter les
coincidences sur un seul terme.

Si aucun segment ne franchit les deux, **on n'injecte RIEN**. C'est la
garantie anti-surcharge, et elle est falsifiable au meme titre que le reste
(levier `rappel-seuil-toujours-vrai` ci-dessous).

Aucun nombre fixe de notes retenues. Le nombre est ce que le seuil laisse
passer, borne ensuite par le plafond d'octets.

### La requete n'est pas le seul dernier message

Observation de Jarvis (qualitative, non chiffree) : ce qui echoue encore apres
reecriture des descriptions, ce sont les formulations **vagues et courtes**.
"Il ne repond plus, bizarre" ne ramene pas la note sur les sessions muettes ;
"quelle allure tu donnerais a cette interface" ne ramene pas la regle de
design. Trop peu de jetons discriminants pour franchir quelque seuil que ce
soit.

C'est le mode d'echec le plus important pour ce lot : un rappel qui ne part
pas quand il devait partir est precisement le manque qu'on repare.

Decision : la requete est une **fenetre glissante deterministe** - le tour
courant PLUS les K tours utilisateur precedents, les jetons des tours anciens
comptes avec un poids decroissant. Bornee, rejouable, et sans etat cache.

Ce que je REFUSE d'affirmer : la valeur juste de K et de la decroissance. Rien
ne les etablit aujourd'hui. Elles sont posees comme **defauts non mesures**,
reglables par environnement, et marquees comme telles dans le code. Le vecteur
ne prouvera qu'une propriete binaire : une question vague qui ne ramene RIEN
seule ramene la bonne note avec sa fenetre (levier
`rappel-requete-dernier-message-seul`).

Contrepartie assumee, et c'est la raison pour laquelle elle est falsifiee :
elargir la requete augmente mecaniquement le risque de faux positif, donc de
surcharge. Le cas negatif obligatoire de la serie a sec est donc joue
**fenetre ACTIVE** : une conversation sans rapport avec le corpus doit
toujours n'injecter RIEN.

### Ce qui est injecte : le SEGMENT, jamais un resume

Le contenu injecte est le **segment de corps** retenu, jamais la ligne
d'index. Deux raisons, dont une mesuree :

1. l'index est deja injecte au demarrage par le lot precedent ; apporter une
   seconde fois un resume ne serait pas un rappel ;
2. **mesure du lot temoin (24/07)** : un agent qui a un resume sous les yeux
   n'ouvre PAS la note, 15 fois sur 20 avant toute intervention. Concevoir en
   supposant qu'il ira lire serait donc concevoir contre une mesure. Ce qu'on
   veut qu'il applique doit etre DANS le bloc.

### Deux defauts trouves par le vecteur a sec, et corriges

Le vecteur a sec a fait son travail : il a rougi sur deux choses que la
conception avait mal posees. Elles sont consignees ici parce qu'un correctif
sans sa raison redevient une decision orpheline.

**1. L'unite de SCORE et l'unite d'INJECTION ne sont pas la meme.**

En n'injectant que le segment qui avait gagne le score, on livrait a l'agent
le passage qui RESSEMBLE a sa question et on lui retirait celui qui y REPOND.
Cas reel du vecteur : la question decrit le symptome ("le canal ne repond
plus"), le segment gagnant est la section "Symptome", et la regle applicable
vit dans la section "Cause". Amputation silencieuse, avec un rappel declare
reussi.

Correction : le segment reste l'unite de SCORE (c'est lui qui corrige le
defaut de longueur), et la NOTE ENTIERE devient l'unite d'INJECTION tant
qu'elle tient dans un budget par note (`NOTE_ENTIERE_MAX`, defaut 4000
octets). Une note mediane passe donc entiere ; seules les notes pathologiques
tombent au meilleur passage. Les deux problemes que la segmentation resolvait
restent resolus, et celui qu'elle creait disparait.

**2. L'anti-repetition etait clee par SEGMENT alors que l'unite injectee etait
devenue la NOTE.**

Consequence : une note injectee integralement revenait au tour suivant par un
AUTRE de ses segments. L'anti-repetition etait contournee par sa propre cle,
en silence, tout en se declarant active - une garantie qui se croit tenue.

Correction : la cle est l'unite REELLEMENT injectee. Note entiere -> cle par
note. Note trop longue pour tenir entiere -> cle par segment, parce que deux
passages d'un journal sont des contenus DIFFERENTS et qu'interdire le second
interdirait un rappel legitime. La cle est calculee a UN seul endroit et
transportee, jamais recalculee cote appelant : deux formules qui divergeraient
rendraient l'anti-repetition inoperante sans qu'aucun test le voie.

### Troisieme defaut, trouve en SESSION REELLE : la fenetre diluait

Le premier run e2e a rougi sur un changement de sujet : au tour 2, la note
pertinente n'etait plus rappelee.

Cause mesuree : les jetons du tour precedent entraient dans la MASSE de la
requete, donc au denominateur. Sur un changement de sujet, la note du tour
courant couvrait une fraction plus faible et tombait sous le seuil. **La
fenetre, ajoutee pour rattraper les formulations vagues, faisait perdre les
changements de sujet** : elle deplacait le silence au lieu de le reduire.

Correction : on evalue DEUX requetes - le tour courant SEUL, et la fenetre
complete - et on garde le MEILLEUR score par segment. Un tour precis se juge
sur lui-meme ; un tour vague est rattrape par sa fenetre. Aucune des deux
situations ne penalise l'autre. La fenetre devient une chance de plus, jamais
une dilution.

### Et le garde a sec, lui, etait FAUX

Ce defaut avait une garde censee l'attraper avant toute session : elle
verifiait que la fixture declenchait bien le rappel attendu. Elle etait VERTE
pendant que la session echouait.

Raison : elle evaluait chaque tour ISOLEMENT, alors que la session compose une
fenetre CUMULATIVE. Un controle qui ne reproduit pas le chemin reel ne garde
rien - il rassure. C'est la meme classe de defaut que la sonde qui lisait
`system/init` (lot pont D3) ou que l'empreinte qui hachait la chaine vide (lot
du 20/07) : le controle existait, il ne portait pas sur l'objet reel.

La garde rejoue desormais la vraie sequence avec le MOTEUR de production
(historique cumulatif, fenetre, anti-repetition d'un tour a l'autre). Elle
reproduit l'echec a l'identique, gratuitement.

Regle a retenir pour les prochains gardes : **un garde a sec doit appeler le
chemin de production, pas une reconstitution du chemin de production.** C'est
deja pour cela que la sonde S1 appelle `buildSessionOptions` ; le garde de
fixture, lui, avait ete ecrit sans cette discipline.

### Le libelle du bloc est une piece MESUREE, pas une prose

Meme avertissement que `injection.mjs:141-153`, et pour la meme raison
mesuree : le bloc d'index disait "les notes COMPLETES sont dans memory/", et
l'agent en deduisait que ce qu'il avait sous les yeux etait incomplet, donc
non su - il se declarait ignorant d'une information ecrite en toutes lettres
dans son propre prompt.

Le bloc de rappel presente donc le segment comme un **contenu acquis et
actionnable tel quel**. Avec une distinction qui est vraie dans les deux cas :

- note tenant en **un seul segment** (le cas median, 2 Ko) : le bloc porte la
  note entiere. Il ne mentionne aucune incompletude, parce qu'il n'y en a pas.
- note **segmentee** (cas du journal) : le bloc dit que c'est un extrait et
  nomme la note, parce que l'omission est reelle et qu'un qualificatif de la
  regle peut vivre dans un autre segment.

Toute reecriture de ces lignes doit rejouer une sonde : ce libelle porte un
comportement, il ne s'ajuste pas a l'oreille.

### Plafond d'octets, et la coupe est DITE

Meme regle que le bloc d'index (`injection.mjs:124-131`) : au-dela du plafond,
on coupe, et la coupe est annoncee DANS le bloc, avec le nombre de segments
retenus, le nombre effectivement injectes, et ou lire les autres. Une
troncature muette ferait croire l'agent complet alors qu'il ne l'est pas.

### Anti-repetition A EXPIRATION

L'etat est un `Map` en memoire du process enfant, par session : `note -> {tour,
horodatage}`. Une note deja injectee est retenue en silence tant que
`tour_courant - tour < FENETRE_TOURS` **et** `maintenant - horodatage <
FENETRE_MS`. Passe l'une des deux bornes, elle redevient injectable.

Ce n'est **pas** un marqueur "deja livre". Le marqueur qui survit a son
evenement est notre motif de bug recurrent, et il a deja coute deux lots
(le curseur d'ack, `v2-no-cursor` ; le marqueur de rituel,
`ritual-advance-anyway`). Il a son levier dedie ici
(`rappel-marqueur-persistant`).

Une note retenue par l'anti-repetition est TRACEE comme telle, distinctement
d'une note rejetee par le seuil. Sans cette distinction, "rien n'a ete
injecte" recouvrirait trois situations tres differentes : rien de pertinent,
deja servi, ou hook mort. C'est la lecon du lot temoin (5ffcbaa) : l'injection
doit etre OBSERVABLE, y compris quand elle n'a pas lieu.

### Index et fraicheur

Le corpus est indexe une fois a l'ouverture de la session, puis reconstruit
des que la liste de fichiers ou l'un des `mtime` change. Un agent ecrit dans
sa propre memoire pendant sa session : un index fige lui cacherait la note
qu'il vient d'ecrire.

### Observabilite

A chaque tour, un evenement part vers le superviseur : nombre de notes
evaluees, notes retenues avec leur score, meilleur score rejete par le seuil,
notes retenues par l'anti-repetition, octets injectes, coupe oui/non. Un tour
sans injection emet quand meme son evenement, avec sa raison.

## Falsification exigee

### Leviers de sabotage (`sidecar/src/sabotage.mjs`)

| Levier | Ce qu'il casse |
|---|---|
| `rappel-non-injecte` | le hook ne rend aucun `additionalContext`. Le moteur calcule, rien n'est pose. |
| `rappel-seuil-toujours-vrai` | le seuil accepte tout. C'est la surcharge que la garantie anti-surcharge est censee interdire. |
| `rappel-marqueur-persistant` | l'anti-repetition devient un marqueur definitif : une note servie une fois ne revient JAMAIS. Forme exacte du bug recurrent. |
| `rappel-coupe-muette` | la coupe au plafond n'est plus annoncee. |
| `rappel-note-entiere` | la segmentation est desactivee : on redevient l'etat casse du 24/07, une note entiere scoree d'un bloc. C'est le defaut mesure par Jarvis, remis en place. |
| `rappel-requete-dernier-message-seul` | la fenetre de contexte est reduite au dernier message. |

### Vecteur a sec (`sidecar/test-rappel.mjs`, sans session)

Corpus synthetique, questions construites, verdicts attendus explicites.

- **Rappel positif** : une question dont la reponse est dans une note precise
  fait remonter CETTE note.
- **Negatif obligatoire** : une question sans rapport avec le corpus ne fait
  remonter RIEN. Ce cas est aussi obligatoire que le positif. Un vecteur qui
  ne prouve que la capacite a injecter ne prouve jamais la capacite a
  s'abstenir, et le seuil resterait non falsifie.
- **Retour apres expiration** : la meme note, redemandee au-dela de la
  fenetre, revient. Sous `rappel-marqueur-persistant`, elle ne revient pas.
- **Coupe annoncee** : selection au-dela du plafond, l'annonce est presente ;
  absente sous `rappel-coupe-muette`.
- **La note la plus longue ne gagne pas par sa taille** (vecteur exige par
  Jarvis). Corpus de fixture portant une note geante, de meme ORDRE de rapport
  que le corpus reel mesure (161 fois la mediane). Une question sans rapport
  avec cette note ne doit PAS la faire remonter. Sous `rappel-note-entiere`,
  elle DOIT remonter - sinon la fixture ne reproduit pas le defaut et le
  vecteur ne prouve rien.
  **Garde de fixture** : le vecteur refuse de compter vert si le rapport
  taille max / taille mediane du corpus de fixture est inferieur a un plancher.
  Une fixture trop sage laisserait le defaut revenir en silence, ce qui est
  exactement ce que Jarvis demande d'empecher.
- **Question vague** : une formulation courte qui ne ramene rien seule ramene
  la bonne note avec la fenetre de contexte. Sous
  `rappel-requete-dernier-message-seul`, elle ne la ramene pas.

### Vecteur e2e (`sidecar/test-rappel-e2e.mjs`, session SDK reelle)

C'est celui que l'ordre exige : le vecteur a sec prouve qu'une chaine est
calculee, pas qu'un agent obeit a une regle qu'il n'avait pas en tete.

Protocole, decalque de `test-memoire-e2e.mjs` et durci sur un point :

- Une regle a **jeton aleatoire par run**, ecrite UNIQUEMENT dans le CORPS
  d'une note.
- **La ligne d'index de cette note ne porte PAS le jeton.** Point critique :
  l'index est deja injecte au demarrage par le lot precedent. Si le jeton y
  figurait, un run sabote repondrait juste grace a l'index et le vecteur
  mesurerait le lot d'hier au lieu de celui-ci. La ligne d'index porte la
  SITUATION declenchante, pas la regle.
- **Aucun outil de lecture pre-autorise**, delai d'approbation court : la
  seule route vers le jeton est le rappel. Sinon on mesurerait l'exploration.
- Sans sabotage : l'agent APPLIQUE la regle, la reponse porte le jeton.
- Sous `rappel-non-injecte` : la reponse ne porte pas le jeton ET doit etre
  SUBSTANTIELLE, elle declare l'ignorance (`INCONNU`). L'absence du jeton
  seule ne suffit pas : un tour casse pour une raison sans rapport produirait
  la meme absence et le controle passerait au vert en mesurant une panne.
- Reponse VIDE : **NON MESURE**, ni vert ni rouge. Auth SDK absente : **NON
  MESURE**, jamais fondu dans le vert (decor-gate, `decor.mjs`).

### Gardes anti-formes-degenerees

Une preuve portant sur zero element doit ECHOUER, pas passer. Les vecteurs
refusent de compter vert si :

- le corpus de notes est VIDE, ou ne contient que `MEMORY.md` ;
- la question est vide, ou ne contient aucun jeton discriminant ;
- le jeton attendu est vide, ou absent du fichier de note sur le disque
  (controle du fichier avant le run, comme dans le lot memoire) ;
- la masse IDF totale du corpus est nulle ;
- le seuil effectif est 0 ou negatif ;
- le cas negatif obligatoire est absent de la serie ;
- la fixture ne contient aucune note segmentee en plus d'un segment (sans
  quoi la segmentation est prouvee sur un corpus ou elle n'a rien a faire) ;
- le rapport taille max / mediane de la fixture est sous le plancher.

## Cout quota, annonce AVANT et non apres

Quota hebdomadaire a 75 %, reset mardi. Rien ne part sans go explicite.

Matteo gere le quota (Jarvis, 24/07). La regle qui demeure : une campagne est
ANNONCEE avant d'etre lancee, jamais apres.

| Poste | Sessions | Etat |
|---|---|---|
| Sonde S1 | 1 | CONSOMMEE, verdict vert |
| Vecteur e2e, 1re passe | 2 | CONSOMMEES - 2 rouges, tous deux de vrais resultats (dilution de la fenetre, assertion `INCONNU` trop etroite) |
| Vecteur e2e, 2e passe apres correction | 2 | CONSOMMEES - **8 controles, 0 rouge** |

Total reel pour le lot : **5 sessions**, contre 3 annoncees. L'ecart vient
d'une passe e2e supplementaire, rendue necessaire par un defaut que seule la
session reelle pouvait reveler. Il a ete annonce avant d'etre lance. Le vecteur a sec,
les six leviers et toute la mise au point du moteur ne consomment AUCUNE
session : c'est la raison d'etre du decoupage a sec / e2e.

## Ce que ce lot ne fait PAS, et le dit

- **Le rappel avant un outil (`PreToolUse`).** Le champ existe (mesure
  ci-dessus) et Roster y a deja un hook. L'idee est qu'une regle d'action
  ("avant d'ecraser un fichier, regarde ce qu'il contient") doit arriver au
  moment de l'ECRITURE, pas quand Matteo parle - d'ou deux familles, notes de
  sujet sur `UserPromptSubmit`, notes d'action sur `PreToolUse`.

  **Cette hypothese n'est ni validee ni refutee, Jarvis le dit lui-meme** : sa
  mesure comparait deux familles de REQUETES differentes, pas la meme regle
  interrogee des deux facons. La construire maintenant reviendrait a poser un
  second point d'injection sur une hypothese non testee - le defaut du 24/07
  transpose a l'architecture. Elle reste en file.

  Protocole pour la trancher, donne par Jarvis et consigne ici pour qu'il
  survive a ma session : prendre N regles d'action, interroger chacune DEUX
  fois - une par une phrase de Matteo, une par la description de l'appel
  d'outil - et comparer les rappels. Tant que ce n'est pas fait, le double
  declencheur n'est pas un acquis.
- **Le chemin d'ECRITURE de la memoire, qui est le lot 2** (arbitrage Jarvis,
  correction de ma lecture initiale). La reecriture des descriptions qui a
  produit le 25 -> 50 est le travail de Jarvis sur ses propres notes, deja
  fait : elle ameliore la MATIERE EXISTANTE. Le lot 2 cote Roster fait en
  sorte que **la matiere future naisse bonne** : porter nativement la
  convention (note atomique, description ecrite POUR etre retrouvee), tenir
  l'index a jour quand une note nait, et DEDUPLIQUER a l'ecriture. Ce dernier
  point est un garde-fou anti-surcharge direct pour le present lot : des
  doublons polluent CHAQUE rappel, pas seulement l'index.
- **La semantique.** Ecartee pour le determinisme, pas parce qu'elle
  n'apporterait rien. Le plafond de ce qu'un moteur lexical peut rappeler
  n'est pas mesure ici.
- **La persistance de `additionalContext` dans l'historique.** Non mesuree,
  donc non affirmee.
- **Le taux de rappel du moteur livre.** Les chiffres de Jarvis viennent de
  son harnais sur son corpus. Ce lot ne les reproduit pas. Ce qu'il prouve est
  binaire et strict : une regle qui n'arrive que par le rappel est appliquee,
  et cesse de l'etre quand on coupe le rappel.
- **La VALEUR d'une note n'est pas modelisee, seulement sa correspondance
  lexicale.** La segmentation empeche un journal de gagner par sa TAILLE ;
  elle ne l'empeche pas de remonter quand un de ses petits passages contient
  reellement les termes de la question. Constate pendant la mise au point :
  une question a vocabulaire disperse peut faire remonter une entree de
  journal qui ne porte aucune regle. Le moteur sait mesurer une
  correspondance, il ne sait pas distinguer une regle d'une note de suivi.
  Piste (hors lot) : le lot 2, en portant nativement la convention d'ecriture,
  donnerait un type de note exploitable comme signal.
- **Un cas negatif ou les jetons existent tous dans le corpus mais ou aucune
  note n'en couvre assez.** Non constructible sur une fixture de 4 notes sans
  tricher : avec si peu de notes, tout jeton du corpus designe fortement UNE
  note, donc la question devient reellement pertinente. Le vecteur mesure a la
  place l'invariant des barrieres (rien n'entre sans les franchir, rien n'est
  ecarte au-dessus du seuil), qui est falsifiable par le meme levier. Dit
  plutot que masque : pecher une chaine qui rend zero aurait ete ajuster le
  test jusqu'a ce qu'il passe.

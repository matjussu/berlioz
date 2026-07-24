# Rappel contextuel : la note pertinente arrive au moment ou elle sert

Ordre du 2026-07-24, lot 1 sur 2. Design-first : ce document fige la
conception AVANT le build. Il separe ce qui est MESURE de ce qui est SUPPOSE,
il nomme la sonde qui manque, et il porte les vecteurs de falsification exiges.

Aucune ligne de code n'est ecrite tant que ce document n'est pas arbitre.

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

### Mesures de Jarvis, citees comme siennes

Sur 103 notes reelles et 30 situations reelles : recherche sur les seules
descriptions, 53 % de rappel ; en ajoutant le corps, 70 %. Apres reecriture
des descriptions pour qu'elles portent la SITUATION declenchante et non la
regle, 25 % -> 50 % sur un jeu tenu a l'ecart.

Je ne les reproduis pas et je ne les revendique pas. Elles sont la SOURCE de
deux decisions de ce document : le corps entre dans le champ de recherche
(sans le corps on perd 17 points), et la reecriture des descriptions est un
levier reel mais qui porte sur les NOTES et non sur le moteur, donc lot 2.

## Etat du terrain : ce qui est SUPPOSE, et la sonde qui le tranche

**Le hook `UserPromptSubmit` se declenche-t-il reellement, a chaque tour,
dans une session a ENTREE STREAMEE ?**

Ce que je viens de mesurer prouve la SURFACE de l'API : le type existe, le
champ existe. Cela ne prouve pas le DECLENCHEMENT. Roster n'alimente pas une
session interactive : `agent-child.mjs:449` passe un generateur asynchrone
(`query({ prompt: messageGenerator() })`) et pousse les tours par
`enqueueUserText`. Le commentaire du SDK sur `UserPromptSubmitHookInput.source`
distingue d'ailleurs `user` (composeur interactif) de `sdk` (entree non
interactive), ce qui suggere que les deux passent, sans le demontrer.

Affirmer aujourd'hui "le hook se declenche a chaque tour" serait exactement le
defaut de `baseline.mjs` du 24/07 : une affirmation porteuse, plausible, non
mesuree, qui commande la forme du code. Tant qu'elle n'est pas mesuree, elle
est marquee **A VERIFIER**.

### Sonde S1 (bloquante, avant tout code de selection)

Une session SDK reelle, deux tours, avec un hook `UserPromptSubmit` qui ne
fait RIEN d'autre que se declarer et renvoyer un `additionalContext` portant
un jeton aleatoire. On mesure trois choses :

1. le hook est-il appele, et a chaque tour (compteur d'appels vs compteur de
   tours) ;
2. le champ `prompt` recu contient-il bien le texte du tour, y compris pour un
   tour issu du bus (`injectEnvelopes`, qui passe par le meme
   `enqueueUserText`) ;
3. le jeton rendu par `additionalContext` parvient-il au modele : on interroge
   l'agent dessus au tour suivant.

Cout : 1 session, 2 a 3 tours. C'est le seul poste de quota avant l'ecriture
du code.

**Verdict S1 vert** : on construit sur le hook, comme prevu.

**Verdict S1 rouge** : repli DECLARE, deja concu, non construit d'avance.
Le point d'injection devient `enqueueUserText` (`agent-child.mjs:58-70`), que
Roster possede entierement et qui est traverse par les DEUX sources de tour
(canal utilisateur et bus). Le moteur de selection est le meme, seule la pose
change. Contrepartie a dire si on y vient : le rappel devient un morceau du
message utilisateur, donc il reste dans l'historique de la conversation au
lieu d'etre attache au tour ; le cout de contexte n'est plus borne par tour
mais cumulatif. C'est un repli plus lourd, pas equivalent.

**Non mesure dans les deux cas, et declare tel quel** : la persistance de
`additionalContext` dans l'historique. Je ne sais pas s'il est ephemere ou
conserve. La sonde S1 ne le dit pas et je ne le supposerai pas.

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

### Score : couverture du poids informationnel de la question

Le score d'une note est la FRACTION du poids informationnel de la question que
cette note couvre. Borne dans [0,1] par construction.

- Tokenisation identique pour la question et les notes : minuscules,
  ponctuation retiree, jetons de moins de 3 caracteres ecartes, liste d'arret
  FR et EN.
- Poids d'un jeton : IDF calcule sur le corpus de notes de CET agent. Un
  terme present partout ne discrimine rien et pese quasi zero.
- Contribution d'un jeton present dans une note : son IDF, sature (une
  occurrence suffit largement ; 40 occurrences ne valent pas 40 fois plus),
  pondere par le champ ou il apparait, et normalise par la longueur du champ
  pour qu'une note longue ne gagne pas par sa seule taille.
- Score = somme des contributions / masse IDF totale des jetons discriminants
  de la question.

Pourquoi cette forme et pas un BM25 brut : un score BM25 n'est pas borne et
depend du corpus, donc aucun seuil absolu n'y est portable d'un agent a
l'autre. Un seuil non portable finit regle empiriquement sur un agent, puis
faux sur tous les autres, sans que rien ne le signale.

### Le seuil, et pas un nombre fixe

Deux barrieres INDEPENDANTES. Une note doit franchir les deux.

1. **Fraction couverte >= SEUIL** (defaut 0.35, reglable par variable
   d'environnement). C'est "cette note repond a une part reelle de la
   question".
2. **Masse IDF absolue couverte >= PLANCHER**. C'est "ce qu'elle couvre pese
   quelque chose". Sans cette seconde barriere, une question d'un seul mot
   rare donnerait une fraction de 1.0 a n'importe quelle note contenant ce
   mot, y compris par accident.

Si aucune note ne franchit les deux, **on n'injecte RIEN**. C'est la garantie
anti-surcharge, et elle est falsifiable au meme titre que le reste (levier
`rappel-seuil-toujours-vrai` ci-dessous).

Aucun nombre fixe de notes retenues. Le nombre est ce que le seuil laisse
passer, borne ensuite par le plafond d'octets.

### Plafond d'octets, et la coupe est DITE

Meme regle que le bloc d'index (`injection.mjs:124-131`) : au-dela du plafond,
on coupe, et la coupe est annoncee DANS le bloc, avec le nombre de notes
retenues, le nombre effectivement injectees, et l'endroit ou lire les autres.
Une troncature muette ferait croire l'agent complet alors qu'il ne l'est pas.

Le contenu injecte est le CORPS de la note, pas sa ligne d'index : l'index est
deja la depuis le demarrage, et apporter une seconde fois un resume ne serait
pas un rappel.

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
- le cas negatif obligatoire est absent de la serie.

## Cout quota, annonce AVANT et non apres

Quota hebdomadaire a 75 %, reset mardi. Rien ne part sans go explicite.

| Poste | Sessions | Tours |
|---|---|---|
| Sonde S1 (bloquante, avant le code) | 1 | 2 a 3 |
| Vecteur e2e, run sans levier | 1 | 3 a 4 |
| Vecteur e2e, run sous `rappel-non-injecte` | 1 | 3 a 4 |

Total pour le lot : **3 sessions**. Le vecteur a sec, les quatre leviers et
toute la mise au point du moteur ne consomment AUCUNE session.

**Demande immediate** : go pour la SEULE sonde S1 (1 session). Tout le design
ci-dessus repose sur une affirmation que je refuse de tenir pour acquise. Les
deux sessions e2e feront l'objet d'une demande separee, au moment ou le code
sera pret a etre falsifie.

## Ce que ce lot ne fait PAS, et le dit

- **Le rappel avant un outil.** `PreToolUse` accepte `additionalContext`
  (mesure ci-dessus) et Roster y a deja un hook. Remonter la regle juste avant
  l'action qu'elle encadre est probablement le declencheur a plus forte
  valeur. Il n'est PAS dans ce lot : un seul point de pose a la fois, chacun
  avec sa falsification.
- **La reecriture des descriptions.** Le gain mesure par Jarvis (25 -> 50 %)
  porte sur les NOTES, pas sur le moteur. Ma lecture du decoupage : c'est le
  lot 2. A confirmer par Jarvis, sans bloquer ce lot.
- **La semantique.** Ecartee pour le determinisme, pas parce qu'elle
  n'apporterait rien. Le plafond de ce qu'un moteur lexical peut rappeler
  n'est pas mesure ici.
- **La persistance de `additionalContext` dans l'historique.** Non mesuree,
  donc non affirmee.
- **Le taux de rappel du moteur livre.** Les chiffres de Jarvis viennent de
  son harnais sur son corpus. Ce lot ne les reproduit pas. Ce qu'il prouve est
  binaire et strict : une regle qui n'arrive que par le rappel est appliquee,
  et cesse de l'etre quand on coupe le rappel.

# Le geste de validation MCP - conception

Ordre `2026-07-31-0025`, lot 4, point 1. Design-first : ce document precede
l'ecriture de l'ecran, et il est soumis a l'audit avant.

Le moteur existe depuis le 24/07 (`2490541`). Les deux verbes
`agent.mcp.etat` et `agent.mcp.valider` sont poses dans `supervisor.mjs`
(2050-2086). **Mesure du 31/07** : `grep -rn "agent\.mcp" src --include=*.ts
--include=*.tsx` ne rend rien. Aucun ecran ne les appelle. Un agent peut donc
avoir des serveurs MCP declares qui n'ont aucune chance de demarrer, et aucun
endroit ou les regarder pour les faire demarrer.

L'ecran Conformite montre l'ecart sans donner le geste - et il montre autre
chose : sa dimension D3 compare le declare au reel d'une session VIVANTE. La
validation, elle, porte sur le PROCHAIN demarrage. Ce sont deux sujets, et les
melanger serait la premiere faute possible sur ce lot.

---

## 1. Ce que le moteur fait reellement - mesure, pas lecture

Mesure a sec du 31/07, script `sidecar/probe-mcp-validation.mjs` (dans ce
depot, rejouable par `node sidecar/probe-mcp-validation.mjs`), sur
`sidecar/src/mcp/declares.mjs` au SHA `e35d2df`. Six passes, dossiers
temporaires, aucune ecriture dans un espace de travail reel. Ce qui suit est ce que la mesure rend, pas ce que les commentaires
annoncent.

### Q1 - une empreinte qui ne concorde plus : BLOQUE, pas signale

| passe | etat rendu | serveurs qui montent |
|---|---|---|
| declare, jamais valide | `en-attente-de-validation` | **aucun** |
| valide, empreinte citee | `valide` | les deux |
| declaration modifiee apres validation | `validation-perimee` | **aucun** |
| un serveur AJOUTE apres validation | `validation-perimee` | **aucun** |

C'est un verrou, pas une alerte. `serveursAMonter` rend `{}` dans les trois
cas ou la concordance manque, et `agent-child.mjs:614` n'a pas d'autre source :
ce que cette fonction rend est **exactement** ce qui est remis au SDK.

Consequence sur les mots : **"valide" peut se dire "il ne demarrera pas sans
que je l'aie vu"**. C'est plus fort que `allowed_tools`, qui ne disait que
"sans approbation". Ici la promesse tient.

Precision qui compte pour l'ecran : la peremption n'efface pas la liste
`valides` du fichier. Un agent perime porte encore la trace de sa validation
d'hier. L'ecran ne doit donc jamais lire `valides` pour dire ce qui monte -
seul `etat` le dit.

### Q2 - la validation porte sur ce qui VA monter

`serveursAMonter` est appelee **une seule fois**, a l'ouverture de la session
(`agent-child.mjs:614`, dans le montage). Aucun autre appel dans
`sidecar/src/` (mesure : `grep -n "serveursAMonter" sidecar/src/**`, deux
occurrences, l'autre etant le verbe `agent.mcp.etat` lui-meme). Le verbe de
validation le dit d'ailleurs lui-meme : il rend `actif_au_prochain_demarrage:
true`.

Donc :

- valider n'allume rien tout de suite ;
- **et surtout : perimer n'eteint rien**. Un agent qui tourne garde la surface
  avec laquelle il a demarre. Si ses serveurs sont montes et que la
  declaration change, ces commandes **continuent de s'executer** jusqu'a
  l'arret de l'agent.

C'est le point le plus dangereux de tout l'ecran. Quelqu'un qui lit "validation
perimee" en rouge conclura "c'est coupe". Ca ne l'est pas. Un ecran qui
laisserait passer ce malentendu fabriquerait exactement la garantie qu'on
croit avoir, et sur de l'execution de commande - plus cher que sur
`allowed_tools`.

### Ce que la validation NE regarde pas

`valider()` compare une empreinte et ecrit. Elle n'ouvre pas la commande, ne
resout pas le binaire, ne verifie aucune signature. **Une empreinte validee
est un constat de non-changement depuis le dernier regard humain, pas un
constat de surete.** L'hypothese de depart est confirmee par la lecture ET par
la mesure.

### FINDING - la garantie de l'empreinte est portee par l'appelant

Passe 6 de la mesure : `valider(dir, { empreinte_vue: null })` rend
`ok: true`. Un appelant qui n'envoie pas d'empreinte tamponne **ce qui est au
disque**, sans que rien n'ait ete montre. Le garde-fou
`if (empreinte_vue && empreinte_vue !== actuelle)` est conditionne a la
presence du parametre, et le verbe du superviseur relaie `empreinte ?? null`.

C'est le motif `feedback_double_carries_the_guarantee` : une route dont la
garantie est portee par son appelant ne garantit rien. Le commentaire du
moteur - "sans cette comparaison, un ecran affiche il y a dix minutes
validerait un fichier modifie depuis" - decrit une protection que le moteur
n'impose pas.

Deux consequences, la seconde etant une question a arbitrer :

1. **Mon ecran cite TOUJOURS l'empreinte qu'il a affichee.** Non negociable, et
   c'est un axe de falsification (cf. §5, F2).
2. **A arbitrer :** faut-il durcir le moteur pour refuser une validation sans
   empreinte citee ? Je ne le fais PAS dans ce lot sans arbitrage - c'est du
   moteur, hors du geste demande, et la lecon du 31/07 s'applique : avant de
   durcir une regle existante, verifier qu'elle est encore voulue. Je le
   signale, je ne le pose pas.

### Observation annexe, NON MESUREE

`supervisor.mjs:897` fait dire au pont que le declare de D3 est `nomsAMonter`,
c'est-a-dire ce qui monterait MAINTENANT. Si une session tourne avec des
serveurs montes et que la declaration change, le pont declarerait moins que ce
que la session porte reellement, et le volet "surface non declaree" pourrait
rougir sur des serveurs parfaitement legitimes. **Plausible, non mesure.** Je
ne construis rien dessus ; je le note pour qu'il soit mesure un jour.

---

## 2. Ou vit le geste

Dans `AgentSettings`, sous `DroitsAgent`, dans la colonne de gauche.

Pourquoi la : c'est le seul ecran ou l'on regle ce qu'un agent peut faire, et
la validation MCP est de cette famille - plus forte encore, puisqu'il s'agit de
demarrage de commandes. La ranger dans la colonne de droite, avec le modele et
l'effort, la ferait lire comme une preference.

**Pas dans la vue mobile**, et je precise pourquoi puisque le durcissement
mobile a ete annule ce matin : je ne pose **aucune garde** entre les droits et
le telephone. Je ne construis simplement pas de surface mobile dans ce lot, ce
qui n'est pas la meme chose - rien de ce que j'ecris n'empechera de le faire.
Si la refonte telephone annoncee par Matteo veut ce geste, il se branchera sur
les memes verbes sans rien avoir a defaire.

**Pas de declaration a la main.** Cet ecran lit et valide, il n'ajoute pas de
serveur. La declaration vient de l'import. C'est dit a l'ecran, parce qu'un
ecran qui montre une liste sans moyen de l'editer laisse chercher le bouton.

---

## 3. Les cinq etats, et ce qu'on ecrit dans chacun

Les etats viennent de `ETAT` (`declares.mjs:46`), et l'ecran les rend tous les
cinq. Aucune retombee muette.

| etat moteur | ce que l'ecran dit | geste offert |
|---|---|---|
| `aucun` | "Aucun serveur MCP declare pour cet agent." | **aucun bouton** |
| `en-attente-de-validation` | "N serveurs declares. Aucun ne demarrera tant que vous ne les aurez pas vus." | le geste |
| `valide` | "Vus et valides le \<date\>. Ils demarreront au prochain lancement." | **aucun bouton** |
| `validation-perimee` | "La declaration a change depuis. Plus rien ne demarrera au prochain lancement." + l'avertissement session vivante | le geste |
| `illisible` | "\<chemin\> n'est pas lisible : rien ne demarrera, et rien ne peut etre valide." | **aucun bouton** |

**Pas de bouton sur `aucun` ni `illisible`** : le moteur refuse les deux
(mesure, passes 5bis et le garde `ILLISIBLE`). Un bouton qui echoue toujours
est un mensonge de plus petite taille, mais un mensonge.

**Pas de bouton sur `valide` non plus** - correction apportee a la
construction. La conception prevoyait un "re-voir" ; il n'aurait rien fait.
Sur un ensemble deja valide, `valider()` reussit et n'ecrit rien de nouveau :
le bouton aurait annonce un geste sans effet, exactement le meme defaut que
sur `aucun`, en plus discret. L'ecran affiche la date de validation et se tait.

### La phrase qui empeche le malentendu

Sur le modele de `DroitsAgent` : repliee, mais son libelle de depliant porte
deja l'essentiel, pour que qui n'ouvre jamais le detail lise quand meme la
seule chose qui pouvait le tromper.

- Libelle du depliant : **"Valider, c'est dire que vous les avez vus - pas
  qu'ils sont surs"**
- Detail : ce que le moteur fait (rien ne demarre sans concordance ; il ne
  regarde pas ce que la commande fait ; changer la declaration remet a zero).

### L'avertissement session vivante

Rendu **uniquement** quand l'agent ne tourne pas / tourne (statut reel), et
seulement dans les etats ou des serveurs peuvent etre montes. Formulation
proposee :

> Ce reglage prend au prochain demarrage. \<Agent\> tourne en ce moment : les
> serveurs demarres avec sa session continuent de s'executer jusqu'a son arret.

Cette phrase est la contrepartie exacte du verrou. Sans elle, le rouge de
"perimee" se lit "coupe".

---

## 4. Ce que l'ecran montre de chaque serveur

On demande a un humain de repondre de **commandes**. Il doit donc les voir :
nom, commande, arguments, en entier, sans troncature (meme regle que la liste
d'outils des droits : on resserre l'espacement, jamais le contenu).

Et l'empreinte affichee, courte mais presente. C'est ce que le geste citera.

### Question ouverte a arbitrer : les variables d'environnement

Un serveur MCP importe porte souvent un `env` avec des jetons. Trois options :

- **(a) cles visibles, valeurs masquees, mention explicite** - l'ecran ecrit
  "3 variables d'environnement, valeurs masquees : elles font partie de ce que
  vous validez sans les voir". Honnete sur le fait que l'empreinte couvre plus
  que l'oeil.
- (b) valeurs visibles - le plus honnete vis-a-vis du "vous validez ce que vous
  voyez", mais les captures de cet ecran partent sur Telegram (mesure du
  31/07 : je produis des captures pour Matteo a chaque lot), donc un jeton
  fuite hors machine.
- (c) masquees avec un bouton "reveler" - (a) plus une porte de sortie.

**Ma reco : (a).** La fuite par capture est un cout certain, la lecture
integrale d'un jeton un benefice faible - personne ne verifie un secret a
l'oeil. Et (a) dit noir sur blanc que l'oeil n'a pas tout vu, ce qui est
justement le genre de phrase que cet ecran doit savoir ecrire. Je prends (c)
si tu preferes garder la porte ; je ne prends (b) dans aucun cas.

---

## 5. Falsification - ce que je construirai

Vecteur `verify/agent-mcp-validation-ui.verif.mjs`, harnais partage
(`~/projets/.claude/verify-kit/`), donc couvert par le garde qui rend visible
un vecteur mort sans verdict.

**Le decor n'invente pas sa donnee d'entree** (lecon du 30/07) : la
declaration est posee par `declarer()`, le vrai ecrivain, celui que l'import
appelle - pas par un `mcp.json` ecrit a la main dans le vecteur.

Assertions, chacune sur le **perimetre exact** de la propriete (cinquieme
famille, 31/07) - donc portees sur `[data-surface="mcp-agent"]`, jamais sur
l'ecran entier :

1. etat `en-attente` : les N serveurs nommes, leurs commandes lisibles, et la
   phrase "aucun ne demarrera" presente.
2. le geste appelle bien `agent.mcp.valider` et l'etat passe a `valide` avec
   une date.
3. etat `perime` : rendu, ET la phrase session-vivante presente quand l'agent
   tourne.
4. vocabulaire, comme sur `agent.droits` : registre affirmatif interdit dans
   la surface ("sur", "securise", "autorise", "protege"), et negation exigee
   ("pas qu'ils sont surs"). "Bloque"/"arrete" interdits s'ils ne sont pas
   qualifies de "au prochain demarrage".
5. masquage des valeurs d'`env` (si option (a) ou (c) retenue) - assertion
   distincte, parce qu'`innerText` d'un `<details>` ferme ne distingue pas
   replie de supprime (piege du 31/07) : je verifie la valeur absente du DOM,
   pas du texte rendu.

**Leviers de falsification (les miens - tu construiras le tien sur un axe que
je n'ai pas choisi, comme convenu) :**

- **F1 - le geste debranche.** `onClick` -> no-op. L'assertion 2 doit rougir.
- **F2 - l'ecran valide sans citer ce qu'il a montre.** L'ecran envoie
  `empreinte: null` au lieu de l'empreinte affichee. La preuve : je modifie la
  declaration au disque DERRIERE l'ecran, puis je clique. Sain, le moteur
  refuse (mesure passe 4). Sous levier, la validation **passe** - et le vecteur
  doit rougir la-dessus. C'est le levier qui porte le FINDING du §1.
- **F3 - la phrase session-vivante retiree.** L'assertion 3 doit rougir. Elle
  est la garantie la plus fragile de l'ecran parce qu'elle est du texte : elle
  doit prouver qu'elle sait manquer.

Levier moteur deja existant et rejoue tel quel :
`mcp-agent-monte-sans-validation` - sous ce levier, un agent en `en-attente`
monte quand meme. Il n'appartient pas a ce lot, mais je verifie qu'il rougit
toujours, parce que c'est la garantie que mon ecran DECRIT.

---

## 6. Registre du non-verifie que ce lot laisse

- Le contraste "perimer n'eteint pas une session vivante" est etabli
  **structurellement** (appel unique au demarrage, mesure par grep) et non par
  une session reelle qu'on perimerait en cours de route. C'est une garantie de
  conception ; je le dis comme tel plutot que de le presenter comme mesure.
- Le durcissement du moteur sur l'empreinte omise (§1, FINDING) n'est pas
  fait. Le trou reste ouvert et connu.
- **Le garde de vocabulaire est un garde PAR MOTIF, et il ne couvre pas la
  paraphrase.** Il interdit une liste de mots ; il n'a aucun moyen d'attraper
  une phrase qui ment sans les employer - "Roster a regarde ces commandes pour
  vous" ne contient aucun mot banni et fabrique la meme fausse garantie. C'est
  la faiblesse structurelle de ce genre de garde, et elle n'est pas mesuree :
  je ne sais pas combien de formulations trompeuses passent. Ecrit ici le
  31/07 pendant l'attente d'audit, SANS toucher au garde - Jarvis construit sa
  falsification sur cet axe, et la renforcer maintenant la lui retirerait.
  Ce que le garde couvre reellement se saura de sa main, pas de la mienne.
- L'observation sur `nomsAMonter` et D3 (§1) reste non mesuree.

---

## 7. Ce que je ne fais pas dans ce lot

`mobile.tailnet` : confirme par Matteo le 31/07 et qualifie d'important, mais
il vient APRES l'audit de ce lot. Un geste de droits a la fois.

Le dispatch d'un chantier vers un ordre et le rejeu global de la mesure de
couverture sont REPORTES par Matteo le 31/07 (backlog, "un test global plus
tard").

Le report du rejeu global ne dispense pas du controle local : **ce lot
n'ajoute aucun verbe**. Il consomme `agent.mcp.etat` et `agent.mcp.valider`,
tous deux poses le 24/07 et jusqu'ici sans appelant. Il ne peut donc pas creer
d'orpheline - il en ferme deux.

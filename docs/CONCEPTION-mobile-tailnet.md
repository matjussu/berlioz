# L'acces distant de la vue mobile - conception et mesures

Ordre `2026-07-31-0025`, lot 4, point 2. Ecrite au fil de la construction et
soumise avec le lot, le point de decision ayant ete pose a l'audit avant
d'ecrire une ligne d'ecran.

Le constat de depart : la vue mobile parlait d'exposition reseau sans jamais
rien mesurer. Elle proposait `http://<adresse du poste sur le WiFi>:8792` - un
gabarit a remplir a la main - pendant que le moteur connaissait l'adresse.

---

## 1. Ce qui existait, et ce qui n'arrivait jamais a l'ecran

Mesures du 31/07, sur `ca201ed`.

| ce qui existe | etat mesure |
|---|---|
| `sidecar/src/mobile/tailnet.mjs` | complet : trois echecs nommes, guides, refus de fabriquer une adresse |
| verbe `mobile.tailnet` (supervisor) | **zero appelant** dans `src/` |
| bloc `tailnet` de `mobile.status` | **mort par construction**, voir ci-dessous |
| `url_distante` de `mobile.status` | valait `http://0.0.0.0:8792/` - une adresse qui ne se compose pas |
| type `EtatEcoute` du front | ne declarait ni `tailnet` ni `url_distante` : la donnee arrivait et etait jetee |

`detecterTailnet()` lance sur la machine de Matteo :
`{present:true, up:true, ipv4:"100.74.235.36", raison:null, guide:null}`.

### Le bloc mort, et pourquoi il ne plantait pas

Il etait garde par `if (estIpTailnet(host_effectif))`. Or la vue mobile ecoute
sur `0.0.0.0` (decision d'exposition de Matteo, WSL). `estIpTailnet("0.0.0.0")`
est faux a tous les coups : **ce bloc ne s'est jamais execute en usage reel**,
et `tailnet` valait `null` a chaque lecture.

Un calcul dont la propre condition interdit l'execution ne plante pas. Il rend
une valeur d'absence qu'on lit comme une information.

### Un second trou, trouve par le vecteur et non par la lecture

Le retour anticipe de `etatMobile()` (cas "rien n'ecoute") ne portait aucun
champ `tailnet`. La vue mobile, qui affiche "Mesure du reseau..." tant que le
champ est absent, restait donc sur ce libelle **a vie** des que l'ecoute etait
eteinte : une attente qui n'attend rien, et qui a l'air d'un chargement.

C'est le cousin de la colonne qui ne pouvait jamais se remplir (30/07). La
detection ne depend pas de l'ecoute - c'est meme eteint qu'elle est la plus
utile, puisqu'elle dit ce qui manque avant d'allumer.

---

## 2. Le point de decision, arbitre avant de coder

**(a) L'ecran detecte et affiche, aucun changement d'ecoute** - retenu.
**(b) Basculer l'ecoute sur l'IP tailnet** - refuse.

(b) rendrait le bloc `tailnet` vivant "proprement", et **restreindrait
l'exposition au seul tailnet**, cassant le chemin WiFi que Matteo utilise. Un
changement d'exposition reseau deguise en amelioration d'affichage, le matin ou
il annonce vouloir PLUS d'acces depuis son telephone. Le bind n'est pas touche.

---

## 3. Trois degres de verite, et l'ecran ne les fond pas

1. **"Tailscale tourne, ce poste porte telle IP"** - `detecterTailnet()`. Vrai,
   utile, et c'est un DRAPEAU : il ne dit pas qu'une requete arrive.
2. **"Cette adresse a repondu depuis ce poste"** - la sonde
   (`mobile/joignable.mjs`), qui COMPOSE l'adresse. Un 401 y est la meilleure
   reponse possible et pas un pis-aller : il prouve d'un coup que le socket a
   repondu SUR CETTE ADRESSE et que la garde d'authentification etait vivante.
3. **"Le telephone peut s'y connecter"** - jamais mesure, et l'ecran le dit.

Sans le degre 2, l'ecran remplacerait un drapeau par un drapeau plus honnete.
Sans la phrase du degre 3, "a repondu" se lit "le telephone y accede".

### Trois etats de sonde, pas deux

`repond` / `ne-repond-pas` / `non-mesure`. La ligne est tiree sur ce que
l'erreur ETABLIT : `ECONNREFUSED` prouve que rien n'ecoute et vaut un vrai
negatif ; un delai depasse ou un hote injoignable ne prouvent rien et tombent
en `non-mesure`. Rendre un timeout comme un verdict negatif fabriquerait une
certitude a partir d'une absence.

La sonde ne tourne PAS dans la relecture periodique de 5 s : elle ouvre une
connexion. A l'ouverture, sur demande, et a chaque bascule d'ecoute.

---

## 4. Falsification

Vecteur `verify/mobile-tailnet-ui.verif.mjs`, **16/16**, `pnpm verify:tailnet`.

Garde de decor sur le DECOR (la CLI Tailscale, jamais l'ecran) : sans tailnet
monte, le vecteur **sort en code 2 avec "NON MESURE"** au lieu de rendre un
vert qui ne vaudrait rien.

| levier | porte sur | effet mesure |
|---|---|---|
| `tailnet-sonde-debranchee` (UI) | l'ecran appelle-t-il le verbe | 3 rouges |
| `tailnet-portee-muette` (UI) | la phrase de portee | 1 rouge |
| `tailnet-joignable-suppose` (moteur) | compose-t-on vraiment | 2 rouges |

### Le levier moteur est reste vert au premier jet

Il vivait APRES le garde "rien n'ecoute", qui le court-circuitait - donc il
restait vert dans le seul cas ou le vecteur le regardait. Un levier qui reste
vert n'est pas un levier rate, c'est un vecteur qui ne prouvait rien (24/07).

Deplace AVANT le garde. Ce n'est pas gonfler le levier, c'est le rendre
FIDELE : le defaut modelise est "on deduit de `up:true` au lieu de composer", et
une telle implementation annoncerait joignable meme sans ecoute, puisque
Tailscale, lui, tourne toujours.

---

## 5. Registre du non-verifie

- **La sonde part de ce poste et y revient.** Elle etablit que le service
  ecoute a cette adresse, pas que le telephone l'atteint : l'etat du tailnet
  cote telephone, ses ACL et le reseau traverse ne se mesurent pas d'ici.
- **Et un cran plus dur** (releve par Jarvis le 31/07, plus fort que le point
  precedent parce qu'il affaiblit la mesure elle-meme) : une requete que le
  poste s'adresse a lui-meme sur sa propre IP tailnet **peut boucler dans la
  pile locale sans jamais sortir**. Elle reussirait donc la ou un pare-feu
  entrant ou une ACL Tailscale bloquerait un vrai client. La sonde prouve que
  le serveur ecoute et que l'adresse se compose ; elle ne prouve pas que la
  porte est ouverte de l'exterieur. C'est la ligne la plus facile a oublier,
  parce que la sonde a l'air d'une mesure de bout en bout.
- Le vecteur ne couvre pas la machine SANS tailnet : il sort en NON MESURE.
  L'etat "Tailscale absent" et son guide d'installation ne sont donc pas
  exerces en headless. Point de recette.
- Bruit de teardown : `EPIPE` du superviseur ecrivant vers le pont deja tue,
  apres `done()`. Sans effet sur le verdict, non traite.

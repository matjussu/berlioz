# Protocole du test d'extinction Berlioz

A lire en entier avant de commencer. Ce test ferme la session de Jarvis et celle
de Claudette : pendant une vingtaine de minutes, personne ne peut repondre a une
question ni rattraper un geste. Tout ce dont Matteo a besoin est ici.

Deux runs, dans cet ordre. Le premier DOIT echouer.

---

## Ce qu'il faut savoir avant de commencer

**Le premier run est cense echouer.** Il mesure le defaut avant correction. Un
verdict qui rendrait REUSSITE au premier run signifierait que le protocole ne
mesure pas ce qu'on croit, et on s'arreterait la. C'est le seul resultat qui
doit inquieter.

**Ce qui revient tout seul apres le test :** Ubuntu, la sentinelle, Berlioz, la
page mobile.

**Ce qui ne revient PAS tout seul :** les terminaux de Jarvis et de Claudette.
Ce sont des terminaux, pas des services. Matteo les relance lui-meme, mais
seulement APRES la fin de l'observation. Les relancer plus tot fausserait le
run : un terminal ouvert maintient Ubuntu en vie, ce qui est exactement ce que
le test cherche a mesurer.

**Duree :** environ 25 minutes par run, presque entierement de l'attente.

---

## RUN 1 - temoin, sur la configuration NON corrigee

### 1. Preparer

Double-cliquer, dans le depot Berlioz :

`\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\Berlioz - PREPARER le test.vbs`

Il copie les outils sur le disque Windows, pose l'instrument qui enregistre qui
arrete Ubuntu, verifie que cet instrument fonctionne vraiment, puis ouvre une
fenetre bleue d'observation.

**Si une fenetre rouge d'erreur apparait : ne pas continuer.** Elle dit ce qui
manque. Sans l'instrument, le test ne repondrait pas a la question posee.

**La fenetre bleue ne doit pas etre fermee** pendant les 20 minutes qui suivent.
Elle n'empeche pas Ubuntu de s'arreter, elle ne fait que regarder.

### 2. Eteindre

Double-cliquer sur le Bureau : `TEST Berlioz - eteindre Ubuntu.vbs`, repondre
**Oui**.

### 3. Ne rien faire pendant 20 minutes

Concretement, ne pas :

- ouvrir Ubuntu, ni un terminal, ni Windows Terminal
- relancer Jarvis ou Claudette
- ouvrir l'explorateur sur un chemin `\\wsl.localhost\...`
- fermer la fenetre bleue

Utiliser le PC pour autre chose est sans effet sur la mesure. Seul ce qui touche
a Ubuntu compte.

La fenetre bleue affiche `Observateur termine` quand c'est fini.

### 4. Lire le verdict

Double-cliquer, dans le depot Berlioz :

`\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\Berlioz - VERDICT du test.vbs`

Il prend le releve le plus recent tout seul et affiche le resultat en clair.

**Resultat attendu : ECHEC**, avec la mention "revient mais ne se maintient pas".
C'est la preuve que le protocole sait detecter le defaut.

Si le verdict rend REUSSITE : s'arreter, ne rien effacer, et le dire. Le
protocole serait a revoir avant d'aller plus loin.

### 5. Relancer les terminaux

Maintenant seulement : relancer Jarvis et Claudette normalement. Ils vont lire
eux-memes le releve et les journaux, il n'y a rien a aller chercher.

---

## Entre les deux runs - poser le correctif

Cette etape est faite par Claudette, une fois le run 1 lu. Elle consiste a
remplacer `C:\Users\MatteoLEPIETRE\berlioz-reveil.vbs` par la version corrigee
et a regler la tache planifiee :

```powershell
& "\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\berlioz-tache.ps1" -Action appliquer
```

Ne pas la faire soi-meme avant que le run 1 soit lu : elle effacerait le temoin.

---

## RUN 2 - sur la configuration corrigee

Exactement les memes gestes, avec deux differences.

A l'etape 1, apres la preparation, changer l'etiquette de l'observation. Fermer
la fenetre bleue ouverte par le preparateur et en ouvrir une avec :

```powershell
& "$env:USERPROFILE\berlioz-observateur-extinction.ps1" -Label corrige -DureeMinutes 20
```

A l'etape 4, le meme `Berlioz - VERDICT du test.vbs` : il prend a nouveau le
releve le plus recent, donc celui du run 2, et affiche l'etiquette qu'il a lue.

**Resultat attendu : REUSSITE**, avec au moins 10 minutes ininterrompues.

### Une verification que la machine ne peut pas faire

L'observateur interroge `localhost`. Il prouve que Berlioz repond du cote WSL,
pas que le telephone y arrive : le trajet passe par Tailscale, qui vit dans
Ubuntu, et Windows n'en fait pas partie. Donc, une fois le run 2 termine, ouvrir
`http://100.74.235.36:8792/` **depuis le telephone** et dire si la page repond.
Sans ce geste, la moitie du chemin reste non verifiee.

---

## Apres les deux runs

Double-cliquer :

`\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\Berlioz - RETIRER l'instrument de test.vbs`

L'instrument de diagnostic n'a plus de raison de tourner. Les journaux restent.

---

## Le geste a connaitre pour plus tard

Une fois le correctif en place, un `wsl --shutdown` volontaire sera defait dans
les cinq minutes : c'est le prix du maintien. Pour eteindre Ubuntu pour de bon :

```powershell
& "\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\berlioz-tache.ps1" -Action suspendre
wsl --shutdown
```

Et pour remettre le maintien :

```powershell
& "\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\berlioz-tache.ps1" -Action reprendre
```

`-Action etat` montre a tout moment ce que porte la tache et si le maintien
tourne.

---

## Etat de verification de ce protocole

Verifie le 31/07/2026, avant tout run reel :

- L'observateur tourne de bout en bout, produit son CSV, et releve correctement
  l'etat de la distribution (run a blanc d'une minute).
- Le verdict rougit sur les trois modes d'echec (aucune coupure, retour absent,
  retour sans maintien) et ne passe que sur une plage continue de 10 min. Teste
  sur quatre CSV construits a la main, puis sur le CSV reel du run a blanc.
- L'instrument de capture pose son controle positif et ECHOUE quand on le
  sabote (fichier `/run/berlioz-sabotage` contenant `muet`).
- `berlioz-tache.ps1 -Action etat` lit bien la tache.
- `Berlioz - VERDICT du test.vbs` choisit le bon releve, lance le verdict,
  recupere sa sortie et l'affiche. Verifie de bout en bout, boite affichee.

**Non verifie a ce jour :** que `wsl.exe --list --running`, appele par
l'observateur toutes les 5 secondes, ne demarre pas la distribution.

Ce non-verifie a une propriete desagreable : s'il demarrait la distribution,
le CSV n'aurait presque aucun `down`, donc le run 1 ne rougirait pas - et un
temoin qui ne rougit pas declenche le critere d'arret. "Le protocole est faux"
et "l'instrument maintient ce qu'il mesure" rendraient donc le meme symptome.

Ils sont separes par un chiffre mesure AILLEURS que dans l'instrument suspect :
l'instrument de capture ecrit une ligne a chaque fois qu'il demarre, donc une
fois par instance de distribution. Le verdict les compte et l'affiche a chaque
run. Un run sans coupure avec une seule instance dit que rien n'a ete coupe ;
le meme run avec beaucoup d'instances dit que la distribution est redemarree en
boucle, donc que l'observateur maintient ce qu'il mesure. Si le journal de
capture est illisible, le verdict le dit et refuse de trancher plutot que de
choisir la cause la plus commode.

Les trois branches ont ete verifiees le 31/07, dont celle a beaucoup
d'instances, obtenue en pointant le verdict sur un journal fabrique.

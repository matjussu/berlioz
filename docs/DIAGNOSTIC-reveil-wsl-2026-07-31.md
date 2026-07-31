# Le reveil d'Ubuntu marche, le maintien non

Etat au 2026-07-31. Diagnostic mesure, options instruites, correctif NON POSE
(en attente d'arbitrage de Matteo). Ordre
`2026-07-31-1922-claudette-berlioz-reveil-doit-maintenir`.

## Ce qui est etabli, et par quelle mesure

Toutes les mesures ci-dessous viennent du journal de la distribution, relu le
31/07/2026 vers 19h25 : `journalctl -b 0 -o short-precise`, fenetre
19:06:00 a 19:08:00.

| Instant | Fait | Ligne de journal |
|---|---|---|
| 19:06:03.80 | La distribution demarre | `kernel: Linux version 6.6.87.2-microsoft-standard-WSL2` |
| 19:06:04.34 | `user@1000.service` demarre | `systemd[1]: Starting user@1000.service` |
| 19:06:04.57 | Il est pret | `systemd[1]: Started user@1000.service` |
| 19:06:04.57 | La sentinelle demarre | `systemd[220]: Started roster-sentinelle.service` |
| 19:06:06.65 | La commande du VBS ouvre sa session root | `systemd-logind[159]: New session 2 of user root` |
| 19:06:21.79 | L'init WSL rompt sa liaison | `WSL (188) ERROR: CheckConnection: getaddrinfo() failed: -5` puis `Operation canceled @p9io.cpp:258 (AcceptAsync)` |
| 19:06:21.79 | 7 ms plus tard, l'arret est annonce | `systemd-logind[159]: The system will power off now!` |
| 19:06:22.83 | L'arret aboutit | `systemd[1]: Reached target poweroff.target` puis `Shutting down.` |
| 19:06:50.69 | Nouvelle instance (Matteo ouvre Ubuntu) | `systemd-journald[39]: Journal started` |

Trois consequences, chacune tiree du tableau et non d'un raisonnement.

**Le paiement du VBS arrive apres coup.** `user@1000.service` est pret a
19:06:04.57, soit 2,1 secondes AVANT que la session root du VBS existe
(19:06:06.65). Ce n'est donc pas `systemctl start user@1000.service` qui
demarre le gestionnaire utilisateur : c'est le `linger`
(`loginctl show-user matteo_linux -p Linger` -> `Linger=yes`, mesure du 31/07).
Le seul effet utile de la commande du VBS est de DEMARRER la distribution ;
sa charge utile est redondante. Cela ne la rend pas nuisible, mais cela
deplace la justification : le commentaire en tete du VBS explique le choix de
cette commande par le demarrage du gestionnaire utilisateur, et cette
justification-la ne tient pas devant la mesure.

**L'arret n'est pas une extinction pour inactivite de processus.** Au moment ou
il est decide, la sentinelle et `tmux-claude.service` tournent
(`systemd[220]: Stopping roster-sentinelle.service` a 19:06:21.86, donc elle
etait vivante). Ce n'est pas "il ne restait rien a faire tourner".

**L'arret suit la fin du client Windows.** La session 2 (le `wsl.exe` du VBS)
vit de 19:06:06.65 a 19:06:21.87, et l'init WSL rompt sa liaison 9p a
l'instant meme ou l'arret est annonce. Aucun autre client n'etait attache.

## Ce qui n'est PAS etabli, et qu'il ne faut pas supposer

**L'appelant de l'arret n'est pas nomme.** La correlation ci-dessus est forte
(7 millisecondes), elle ne prouve pas qui a appele. Le journal ne dit pas si
l'init WSL a emis un appel D-Bus a `login1`, ou un signal direct a PID 1, ou
autre chose. C'est ce que l'instrument `scripts/berlioz-capture-arret.sh` doit
trancher pendant le run temoin. Tant qu'il n'a pas parle, "WSL arrete la
distribution quand plus aucun client n'est attache" est une **hypothese
coherente avec la mesure**, pas un fait etabli.

**Le delai de 15 secondes n'est pas explique.** Il s'ecoule 15,15 s entre
l'ouverture de la session root et l'annonce de l'arret, alors que
`systemctl start` sur une unite deja active devrait rendre la main aussitot.
Rien dans le journal ne dit si ce delai est un temps de grace de WSL ou une
lenteur de la commande. A ne pas citer comme constante.

**Aucun reglage de maintien n'a ete trouve, ce qui n'est pas la meme chose
qu'il n'en existe pas.** `wsl.exe --help` sur WSL 2.6.3.0 (mesure du 31/07) ne
propose aucune option de maintien de distribution. `vmIdleTimeout=-1` est deja
pose dans `.wslconfig` et porte sur la machine virtuelle. Je n'ai pas audite
les cles non documentees de `.wslconfig`.

**Les executions de 18:06 et 18:11 restent inexpliquees**, l'historique du
Planificateur etant desactive. Rien a construire dessus.

## Un piege de mesure a connaitre

`uptime -s` et `journalctl --list-boots` ne detectent PAS l'arret d'une
distribution. Le 31/07 a 19h25, `uptime -s` rend `19:06:02` et `--list-boots`
ne montre qu'un seul boot depuis 19:06:03, alors que la distribution s'est bel
et bien arretee a 19:06:22 et a redemarre a 19:06:50. La raison : ces deux
commandes mesurent le NOYAU, donc la machine virtuelle WSL, qui survit a
l'arret d'une distribution (`vmIdleTimeout=-1`). Pour voir les instances de
distribution, lire les `Journal started` / `Shutting down.` dans le journal.

Qui lit `uptime` pour juger de la sante de Berlioz lit la mauvaise chose.

## Etat de la tache planifiee

Mesure du 31/07 via `Get-ScheduledTask -TaskName 'Berlioz-Reveil-WSL'` :

- Action : `wscript.exe C:\Users\MatteoLEPIETRE\berlioz-reveil.vbs`
- Declencheur : unique, horaire, `StartBoundary 2026-07-31T14:11:00`, repetition
  toutes les 5 minutes. **Aucun declencheur au demarrage ni a l'ouverture de
  session.**
- `LogonType: Interactive`, `RunLevel: Limited` : la tache ne tourne que quand
  Matteo est ouvert en session interactive.
- `MultipleInstances: IgnoreNew` : une nouvelle occurrence est ignoree tant que
  la precedente tourne encore.
- `ExecutionTimeLimit: PT72H`.

Les deux dernieres lignes comptent pour l'option A ci-dessous.

## Options de correctif

Aucune n'est posee. Matteo arbitre.

### Option A - la tache elle-meme tient la distribution ouverte

Remplacer `shell.Run(cmd, 0, False)` par un appel BLOQUANT vers une commande
qui ne rend jamais la main, par exemple `wsl.exe -d Ubuntu -e sleep infinity`,
avec `shell.Run(cmd, 0, True)`. Le `wscript.exe` reste alors vivant, donc
l'occurrence de tache reste "en cours", donc `IgnoreNew` fait que les
declenchements suivants ne font rien. Si la distribution tombe, la commande
meurt, l'occurrence se termine, et le declenchement suivant (au plus 5 minutes)
relance tout : demarrage ET maintien, par le meme geste.

- Ce que ca demande en plus : passer `ExecutionTimeLimit` a "aucune limite",
  sinon la tenue est coupee toutes les 72 heures.
- Defaut : un `wscript.exe` et un `wsl.exe` invisibles en permanence dans la
  session de Matteo. Un processus qu'on ne s'explique pas est une dette ; il
  faut qu'il soit documente la ou on le trouvera.
- Defaut : `wsl --shutdown` volontaire de Matteo sera defait dans les 5 minutes.
  Il faut un moyen de suspendre (desactiver la tache) et le dire.
- Defaut non leve : `LogonType: Interactive`. Apres un redemarrage de Windows
  sans ouverture de session, rien ne tourne. Ce trou existe deja aujourd'hui.
- Ne demande aucun droit administrateur.

### Option B - declarer la distribution au demarrage de Windows

Ajouter un declencheur "au demarrage" et passer la tache en compte systeme.

- Defaut serieux : WSL est par utilisateur. Une distribution demarree sous
  SYSTEM n'est pas la meme instance que celle de la session de Matteo. Risque
  d'avoir deux instances, ou une instance ou le `linger` de l'UID 1000 ne joue
  pas comme attendu. **Non mesure de mon cote.** A ne pas retenir sans un essai
  dedie.
- Demande des droits administrateur.

### Option C - un declencheur a l'ouverture de session, en complement

Ajouter un declencheur "a l'ouverture de session de Matteo" a la tache
existante. Ne corrige rien tout seul : reduit seulement le delai de retour
apres un redemarrage de Windows, de 5 minutes a quelques secondes.

- Se combine avec A. Sans cout, sans droit particulier.

### Option D - relancer Berlioz a chaque tick, sans rien maintenir

Ecartee par la mesure : la distribution ne vit qu'une quinzaine de secondes
apres le depart du dernier client. Un service ne peut pas s'y maintenir.

### Ce que je recommande

**A + C.** A est le seul des quatre qui traite la cause mesuree avec un seul
mecanisme, sans droit administrateur, et qui se repare tout seul. C coute une
ligne et raccourcit le retour apres un redemarrage de Windows. B garde un
angle mort non mesure sur les instances par utilisateur : je ne le proposerais
qu'apres un essai dedie, et seulement si le trou "session non ouverte" devient
un vrai probleme.

Matteo tranche.

## Comment le prouver, et comment prouver que la preuve sait rougir

Un test d'extinction ferme la session qui servirait a l'observer. Le protocole
ci-dessous est donc entierement relisible apres coup.

### Instruments (dans ce depot)

- `scripts/windows/berlioz-observateur-extinction.ps1` - tourne cote Windows,
  sonde `http://localhost:8792/` toutes les 5 s, ecrit un CSV horodate dans le
  profil Windows. Il n'ouvre AUCUN client WSL : il ne maintient donc pas ce
  qu'il mesure.
- `scripts/windows/berlioz-verdict-extinction.ps1` - rend REUSSITE seulement si
  le run contient une vraie coupure, ET que Berlioz revient, ET que la plage OK
  finale dure au moins 10 minutes. Code de sortie 0 ou 1.
- `scripts/berlioz-capture-arret.sh` - cote Linux, sous `sudo`, nomme
  l'appelant de l'arret. Porte son propre controle positif.

Le verdict a ete falsifie le 31/07 sur quatre CSV construits a la main, avant
tout run reel. Resultats mesures (code de sortie reel) :

| Cas | Attendu | Obtenu |
|---|---|---|
| Tout OK, aucune coupure | ECHEC (preuve sur zero evenement) | ECHEC, code 1 |
| Intermittent, finissant sur KO | ECHEC | ECHEC, code 1 |
| Intermittent, finissant sur OK | ECHEC sur le maintien | ECHEC, code 1, "revient mais ne se maintient pas" |
| Coupure puis 12 min continues | REUSSITE | REUSSITE, code 0 |

Le troisieme cas est celui qui compte : il isole la condition de maintien, la
seule qui distingue le correctif du defaut.

### Deroule

1. Lancer `sudo ./scripts/berlioz-capture-arret.sh` dans un terminal. Verifier
   qu'il affiche que le controle positif est passe.
2. Lancer l'observateur avec `-Label temoin` dans une fenetre PowerShell.
3. **Run temoin, configuration NON corrigee.** Double-cliquer le VBS de test.
   Ne rien ouvrir. Attendre la fin de l'observation.
4. Passer le verdict sur le CSV temoin : il DOIT rendre ECHEC. S'il rend
   REUSSITE, le protocole ne mesure pas ce qu'on croit et il faut s'arreter la.
5. Relire `/var/log/berlioz-capture-arret.log` : c'est la que se nomme
   l'appelant de l'arret.
6. Poser le correctif arbitre.
7. **Run corrige**, meme protocole, `-Label corrige`. Le verdict doit rendre
   REUSSITE.

### Bornes de ce protocole, enoncees d'avance

- L'observateur sonde `localhost:8792` et prouve donc que Berlioz repond du
  cote WSL. Il ne couvre PAS le trajet tailnet : depuis Windows, l'IP
  `100.74.235.36` expire, faute de Tailscale sur Windows (mesure du 31/07 ;
  `C:\Program Files\Tailscale` n'existe pas). Le trajet tailnet se verifie
  depuis un noeud du tailnet, donc depuis le telephone, une fois a la fin de
  chaque run.
- L'observateur appelle `wsl.exe --list --running` a chaque tour. Que cette
  commande ne demarre pas la distribution n'est PAS etabli. Le run temoin le
  dira : si elle la demarrait, le journal montrerait un demarrage toutes les
  5 secondes.

## Ce qui vit hors du depot

Ce maillon n'est pas versionnable : il vit dans le profil Windows de Matteo et
dans le Planificateur de taches. Sans cette section, il disparait au prochain
PC.

| Chemin ou objet | Role | Versionnable |
|---|---|---|
| `C:\Users\MatteoLEPIETRE\berlioz-reveil.vbs` | Reveille la distribution toutes les 5 min | Non. Copie de reference a poser dans `scripts/windows/` une fois le correctif arbitre. |
| `C:\Users\MatteoLEPIETRE\Desktop\TEST Berlioz - eteindre Ubuntu.vbs` | Declenche un test d'extinction | Non. Idem. |
| Tache `Berlioz-Reveil-WSL` | Porte le declencheur et `IgnoreNew` | Non, mais son XML s'exporte : `schtasks /query /tn Berlioz-Reveil-WSL /xml`. A deposer dans `scripts/windows/` apres arbitrage. |
| `C:\Users\MatteoLEPIETRE\.wslconfig` | `vmIdleTimeout=-1`, memoire, swap | Non. Contenu relu le 31/07, reproduit plus haut. |
| `loginctl` linger sur `matteo_linux` | Demarre `user@1000` au demarrage de la distribution | Pose par `sentinelle/install/installer.sh`. |

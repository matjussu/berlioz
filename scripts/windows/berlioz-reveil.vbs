' Berlioz - reveil ET maintien d'Ubuntu depuis Windows.
'
' COPIE DE REFERENCE. Le fichier qui s'execute vit dans
' C:\Users\MatteoLEPIETRE\berlioz-reveil.vbs, hors de ce depot. Celui-ci existe
' pour que le maillon ne disparaisse pas au prochain PC. Les deux doivent rester
' identiques ; si l'un change, reporter dans l'autre.
'
' POURQUOI CE FICHIER EXISTE. La sentinelle de Berlioz vit A L'INTERIEUR
' d'Ubuntu : elle releve Berlioz quand il tombe, mais elle tombe avec Ubuntu.
' Rien de ce qui vit dans Ubuntu ne peut relancer Ubuntu. Ce script est le seul
' maillon qui se trouve au-dessus.
'
' CE QU'IL FAIT. Il lance une commande WSL qui ne rend JAMAIS la main. Ce faisant
' il demarre la distribution si elle est tombee, et il reste attache tant qu'elle
' vit. Les deux effets viennent du meme geste.
'
' POURQUOI LE True DU Run, ET PAS LE False D'AVANT. C'est le coeur du correctif.
' Avec False, wscript rendait la main aussitot, plus aucun client Windows n'etait
' attache a la distribution, et elle s'arretait. Mesure du 31/07/2026 : reveil a
' 19:06:03, sentinelle a 19:06:04, Berlioz relance a 19:06:10, puis arret a
' 19:06:21 - quinze secondes apres que la commande a rendu la main. Avec True,
' wscript attend la fin de la commande, donc pour toujours, donc un client reste
' attache.
'
' POURQUOI CELA NE FAIT PAS S'EMPILER LES PROCESSUS. La tache planifiee
' Berlioz-Reveil-WSL est reglee sur MultipleInstances=IgnoreNew (releve du
' 31/07). Tant que ce wscript vit, l'occurrence de tache est "en cours" et les
' declenchements suivants sont ignores. Quand la distribution tombe, la commande
' meurt, l'occurrence se termine, et le declenchement suivant relance tout, en
' cinq minutes au plus. C'est ce qui rend le maillon auto-reparant.
'
' CE QUE CE FICHIER NE FAIT PLUS, ET POURQUOI. Il ne demarre plus
' user@1000.service. Mesure du 31/07 : ce service est pret a 19:06:04.57, soit
' 2,1 secondes AVANT que la session root de l'ancienne commande existe
' (19:06:06.65). Ce n'est donc pas cette commande qui le demarrait, c'est le
' linger (loginctl show-user matteo_linux -p Linger -> Linger=yes). L'ancienne
' justification etait fausse ; la retirer sans laisser le comportement orphelin :
' le gestionnaire utilisateur est demarre par le linger, pose par
' sentinelle/install/installer.sh.
'
' CE CORRECTIF REPOSE SUR UNE HYPOTHESE NON TRANCHEE. Lire ceci avant de le
' citer. Ce qui est prouve : l'init WSL (PID 188) rompt sa liaison 9p a
' 19:06:21.785 ("Operation canceled @p9io.cpp:258"), logind annonce l'arret 7 ms
' plus tard, et la distribution n'etait PAS vide - la sentinelle y tournait
' encore. Ce qui n'est PAS prouve : que ce soit l'absence de client attache qui
' declenche l'arret. Une correlation a 7 ms est forte, elle ne nomme pas
' l'appelant. La capture D-Bus qui devait le trancher n'a jamais tourne sur un
' vrai arret.
' Autrement dit, ce correctif traite une cause vraisemblable, pas une cause
' etablie. S'il ne suffit pas, ce n'est pas une surprise : c'est ce paragraphe.
'
' ET IL N'A PAS ETE PROUVE DE BOUT EN BOUT. Le test qui l'aurait prouve - eteindre
' Ubuntu, ne rien ouvrir, verifier que Berlioz repond en continu pendant dix
' minutes - etait pret, avec son temoin sur la configuration non corrigee. Matteo
' l'a ecarte le 31/07 a 23h09 et a demande a poser A sans le jouer, le concierge
' Windows couvrant l'echec. Ce qui a ete mesure apres application : un client WSL
' persistant existe et survit. Ce qui reste non mesure : le cycle complet, arret
' puis retour durable.
' Protocole conserve : docs/PROTOCOLE-test-extinction.md dans le depot berlioz.
'
' PIEGE DE MESURE, a retenir avant de juger de la sante de Berlioz. "uptime -s"
' et "journalctl --list-boots" ne voient PAS l'arret d'une distribution : ils
' mesurent le noyau, donc la VM, qui survit. Le 31/07 a 19h25 ils ne montraient
' qu'un seul demarrage depuis 19:06:03, alors que la distribution s'etait arretee
' a 19:06:22 et relancee a 19:06:50. Pour voir les instances, lire les
' "Journal started" et "Shutting down." du journal.
'
' CE QUE CE FICHIER LAISSE OUVERT. La tache tourne en LogonType=Interactive : si
' Windows demarre sans que Matteo ouvre sa session, rien ne tourne. Ce trou
' existait deja avant ce correctif et n'est pas traite ici.
'
' COMMENT SUSPENDRE. Un "wsl --shutdown" volontaire sera defait dans les cinq
' minutes. Pour l'empecher : scripts/windows/berlioz-tache.ps1 -Action suspendre.
'
' Pose par Jarvis le 31/07/2026. Corrige par Claudette le 31/07/2026 apres le
' test d'extinction temoin.
' Tache associee : Berlioz-Reveil-WSL (Planificateur de taches, session utilisateur).

Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run "wsl.exe -d Ubuntu -e sleep infinity", 0, True

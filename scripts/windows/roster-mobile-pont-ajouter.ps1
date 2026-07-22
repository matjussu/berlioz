# PONT WINDOWS pour la vue mobile de Roster (WSL2).
#
# POURQUOI CE SCRIPT EXISTE
# Roster tourne dans WSL2, dont le reseau est un NAT prive : cote Linux, la
# machine n'a AUCUNE interface du reseau local (seulement 172.30.x). Un
# telephone sur le WiFi ne peut donc pas joindre Roster, quelle que soit
# l'interface d'ecoute choisie dans l'application - l'adresse n'existe pas sur
# le WiFi. C'est une limite de l'ENVIRONNEMENT de developpement, pas du
# produit : une application native Windows ou Mac n'aurait pas ce mur.
#
# CE QUE CE SCRIPT FAIT, exactement deux choses :
#   1. une redirection de port : ce qui arrive sur 192.168.1.13:8792 (adresse
#      du poste sur le WiFi, portee par Windows) est renvoye vers
#      172.30.42.207:8792 (adresse de WSL, ou Roster ecoute) ;
#   2. une regle de pare-feu entrante sur le port 8792, limitee au profil
#      PRIVE - donc au reseau domestique, pas a un WiFi public.
#
# CE QU'IL NE FAIT PAS : il n'ouvre rien vers Internet, et il ne donne acces a
# aucune donnee par lui-meme. La vue mobile reste en lecture seule et exige un
# appairage : sans code, toute requete de donnee recoit un 401. Le pont rend
# le service ATTEIGNABLE ; il ne l'authentifie pas - c'est l'appairage qui
# protege les donnees. Une machine du reseau local pourra donc voir qu'un
# service repond sur ce port, sans rien pouvoir en lire.
#
# REVERSIBLE : voir roster-mobile-pont-retirer.ps1, qui defait exactement ces
# deux memes choses.
#
# A LANCER EN ADMINISTRATEUR (les deux operations exigent une elevation).

$ErrorActionPreference = 'Stop'

$AdresseWifi = '192.168.1.13'   # adresse du poste sur le reseau local (Windows)
$AdresseWsl  = '172.30.42.207'  # adresse de WSL, ou Roster ecoute
$Port        = 8792             # port dedie de la vue mobile
$NomRegle    = 'Roster vue mobile 8792'

Write-Host "Pont Roster : $AdresseWifi`:$Port  ->  $AdresseWsl`:$Port" -ForegroundColor Cyan

# 1. Redirection de port. On retire d'abord une eventuelle regle identique,
#    pour que relancer ce script ne cree pas de doublon.
netsh interface portproxy delete v4tov4 listenaddress=$AdresseWifi listenport=$Port 2>$null | Out-Null
netsh interface portproxy add v4tov4 `
  listenaddress=$AdresseWifi listenport=$Port `
  connectaddress=$AdresseWsl connectport=$Port

# 2. Pare-feu, profil PRIVE uniquement.
if (Get-NetFirewallRule -DisplayName $NomRegle -ErrorAction SilentlyContinue) {
  Write-Host "Regle de pare-feu deja presente, inchangee." -ForegroundColor DarkGray
} else {
  New-NetFirewallRule -DisplayName $NomRegle -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $Port -Profile Private | Out-Null
  Write-Host "Regle de pare-feu creee (profil prive)." -ForegroundColor Green
}

Write-Host ""
Write-Host "Etat des redirections :" -ForegroundColor Cyan
netsh interface portproxy show v4tov4

Write-Host ""
Write-Host "Sur le telephone, saisir : http://$AdresseWifi`:$Port" -ForegroundColor Yellow
Write-Host "Rappel : l'ecoute doit AUSSI etre allumee dans Roster (Vue mobile)." -ForegroundColor Yellow
Write-Host "Pour tout defaire : roster-mobile-pont-retirer.ps1" -ForegroundColor DarkGray

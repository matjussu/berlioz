# RETRAIT du pont Windows de la vue mobile Roster.
#
# Defait exactement ce que roster-mobile-pont-ajouter.ps1 a fait, et rien
# d'autre : la redirection du port 8792 et la regle de pare-feu associee. Les
# autres redirections (par exemple celle du port 4173, anterieure et sans
# rapport) ne sont PAS touchees.
#
# A LANCER EN ADMINISTRATEUR.

$ErrorActionPreference = 'Continue'

$AdresseWifi = '192.168.1.13'
$Port        = 8792
$NomRegle    = 'Roster vue mobile 8792'

Write-Host "Retrait du pont Roster sur le port $Port" -ForegroundColor Cyan

netsh interface portproxy delete v4tov4 listenaddress=$AdresseWifi listenport=$Port

if (Get-NetFirewallRule -DisplayName $NomRegle -ErrorAction SilentlyContinue) {
  Remove-NetFirewallRule -DisplayName $NomRegle
  Write-Host "Regle de pare-feu retiree." -ForegroundColor Green
} else {
  Write-Host "Aucune regle de pare-feu a retirer." -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "Redirections restantes :" -ForegroundColor Cyan
netsh interface portproxy show v4tov4

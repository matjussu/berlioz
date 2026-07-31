# Verdict d'un test d'extinction Berlioz, a partir du CSV de l'observateur.
#
# CE QU'IL EXIGE POUR DIRE REUSSITE, et pourquoi chacune des trois conditions.
#   1. Le run contient au moins une coupure reelle (une ligne KO). Sans coupure,
#      le CSV ne mesure rien : tout-OK d'un bout a l'autre voudrait dire que la
#      distribution n'a jamais ete arretee. Une preuve qui porte sur zero
#      evenement doit ECHOUER, pas passer.
#   2. Berlioz revient apres la coupure (au moins un OK apres le dernier KO).
#   3. Il RESTE joignable : la derniere plage OK ininterrompue dure au moins
#      DureeMinimaleMinutes. C'est la condition qui distingue le correctif du
#      defaut. Le defaut mesure le 31/07 rend Berlioz joignable environ dix-huit
#      secondes toutes les cinq minutes : il satisfait 1 et 2, et echoue sur 3.
#
# CE SCRIPT SAIT DONC ROUGIR, et on l'exige : on le passe sur le CSV du run
# temoin (configuration NON corrigee) et il doit rendre ECHEC. Un verdict qui
# n'a jamais rougi dans le meme instrument et le meme protocole ne dit rien.
#
# Code de sortie : 0 si REUSSITE, 1 si ECHEC. Utilisable comme porte.

param(
  [Parameter(Mandatory = $true)]
  [string]$Fichier,

  [int]$DureeMinimaleMinutes = 10
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $Fichier)) {
  Write-Host "ECHEC : fichier introuvable : $Fichier"
  exit 1
}

$lignes = Import-Csv -Path $Fichier -Delimiter ';'

if ($lignes.Count -lt 2) {
  Write-Host "ECHEC : $($lignes.Count) releve(s). Le run n'a rien mesure."
  exit 1
}

$premier = [datetime]::Parse($lignes[0].instant)
$dernier = [datetime]::Parse($lignes[-1].instant)
$nbKO = ($lignes | Where-Object { $_.berlioz -eq 'KO' }).Count
$nbOK = ($lignes | Where-Object { $_.berlioz -eq 'OK' }).Count

Write-Host "Fichier   : $Fichier"
Write-Host "Releves   : $($lignes.Count) ($nbOK OK, $nbKO KO)"
Write-Host "Fenetre   : $premier -> $dernier"

# Condition 1 : une coupure reelle a bien eu lieu.
if ($nbKO -eq 0) {
  Write-Host ""
  Write-Host "ECHEC : aucune coupure dans le run. Ubuntu n'a jamais ete arrete,"
  Write-Host "        ce CSV ne prouve donc rien sur le retour ni sur le maintien."
  exit 1
}

# Condition 2 : Berlioz est revenu apres la derniere coupure.
$dernierKO = $null
for ($i = $lignes.Count - 1; $i -ge 0; $i--) {
  if ($lignes[$i].berlioz -eq 'KO') { $dernierKO = $i; break }
}

if ($dernierKO -eq $lignes.Count - 1) {
  Write-Host ""
  Write-Host "ECHEC : le run se termine sur un KO. Berlioz n'est pas revenu"
  Write-Host "        avant la fin de l'observation."
  exit 1
}

# Condition 3 : la plage OK finale dure assez longtemps.
$debutPlage = [datetime]::Parse($lignes[$dernierKO + 1].instant)
$duree = $dernier - $debutPlage

# Toutes les coupures, pour lire le profil intermittent d'un coup d'oeil.
$coupures = 0
for ($i = 1; $i -lt $lignes.Count; $i++) {
  if ($lignes[$i].berlioz -eq 'KO' -and $lignes[$i - 1].berlioz -eq 'OK') { $coupures++ }
}

Write-Host "Coupures  : $coupures"
Write-Host "Retour    : $debutPlage"
Write-Host "Maintien  : $([math]::Round($duree.TotalMinutes, 1)) min ininterrompues (exige : $DureeMinimaleMinutes min)"
Write-Host ""

if ($duree.TotalMinutes -lt $DureeMinimaleMinutes) {
  Write-Host "ECHEC : Berlioz revient mais ne se maintient pas."
  Write-Host "        C'est le profil du defaut mesure le 31/07/2026."
  exit 1
}

Write-Host "REUSSITE : Berlioz est revenu seul et s'est maintenu."
exit 0

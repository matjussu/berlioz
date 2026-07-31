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

  [int]$DureeMinimaleMinutes = 10,

  # Journal de l'instrument de capture. Il sert ici a une seule chose, decrite
  # au bas de ce fichier : separer deux causes qui rendent le meme symptome.
  # Vide par defaut : le choix du chemin se fait plus bas, et il n'est pas
  # anodin.
  [string]$JournalCapture = ''
)

# OU CHERCHER LE JOURNAL DE CAPTURE, ET POURQUOI PAS DANS LA DISTRIBUTION.
# Ce verdict se lit AVANT que Matteo relance quoi que ce soit, donc pendant que
# la distribution est encore dans l'etat intermittent que le run vient de
# mesurer. Le chemin \\wsl.localhost est alors injoignable la plupart du temps.
# L'observateur en depose une copie sur le disque Windows pendant le run ;
# c'est elle qu'on lit en premier. On ne retombe sur la distribution que si la
# copie manque, et on accepte que ca echoue - le verdict sait dire qu'il ne
# peut pas separer les causes plutot que d'en inventer une.
if (-not $JournalCapture) {
  $copieLocale = Join-Path $env:USERPROFILE 'berlioz-capture-arret.log'
  if (Test-Path $copieLocale) { $JournalCapture = $copieLocale }
  else { $JournalCapture = '\\wsl.localhost\Ubuntu\var\log\berlioz-capture-arret.log' }
}

$ErrorActionPreference = 'Stop'

# COMBIEN D'INSTANCES DE DISTRIBUTION ONT DEMARRE PENDANT LE RUN.
# L'instrument de capture ecrit "=== capture demarree ===" a chaque fois qu'il
# demarre, donc une fois par instance de distribution. Les compter donne un
# chiffre que le CSV ne peut pas donner, et qui est mesure ailleurs que dans
# l'instrument suspect.
function Get-NombreInstances {
  param([string]$Chemin)
  try {
    if (-not (Test-Path $Chemin)) { return -1 }
    return @(Select-String -Path $Chemin -Pattern 'capture demarree' -SimpleMatch).Count
  }
  catch { return -1 }
}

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

$instances = Get-NombreInstances -Chemin $JournalCapture
if ($instances -ge 0) {
  Write-Host "Instances : $instances demarrage(s) de distribution pendant le run"
}
else {
  Write-Host "Instances : journal de capture illisible, comptage indisponible"
}

# Condition 1 : une coupure reelle a bien eu lieu.
if ($nbKO -eq 0) {
  Write-Host ""
  Write-Host "ECHEC : aucune coupure dans le run. Ubuntu n'a jamais ete arrete,"
  Write-Host "        ce CSV ne prouve donc rien sur le retour ni sur le maintien."
  Write-Host ""
  # DEUX CAUSES, UN SEUL SYMPTOME. Un CSV sans coupure veut dire soit que le
  # protocole ne coupe rien, soit que l'observateur MAINTIENT la distribution -
  # son appel "wsl.exe --list --running" toutes les 5 secondes la redemarrerait
  # alors sans arret. Les deux rendent le meme CSV. Le comptage d'instances les
  # separe, et il est mesure ailleurs que dans l'instrument suspect.
  if ($instances -gt 3) {
    Write-Host "        CAUSE PROBABLE : l'observateur maintient ce qu'il mesure."
    Write-Host "        $instances demarrages de distribution pour un run sans coupure visible :"
    Write-Host "        la distribution est redemarree en boucle, vraisemblablement par"
    Write-Host "        l'appel wsl.exe --list --running de l'observateur. Retirer cet"
    Write-Host "        appel de l'observateur et rejouer. Le protocole n'est pas en cause."
  }
  elseif ($instances -ge 0) {
    Write-Host "        CAUSE PROBABLE : le protocole ne coupe rien."
    Write-Host "        $instances demarrage(s) seulement : la distribution ne redemarre pas"
    Write-Host "        en boucle, l'observateur n'est donc pas en cause. C'est l'extinction"
    Write-Host "        elle-meme qui n'a pas eu lieu, ou pas ete vue."
  }
  else {
    Write-Host "        CAUSE NON SEPAREE : sans le journal de capture, on ne peut pas"
    Write-Host "        dire si le protocole ne coupe rien ou si l'observateur maintient"
    Write-Host "        ce qu'il mesure. Ne pas conclure."
  }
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

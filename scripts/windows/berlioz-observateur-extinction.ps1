# Observateur de test d'extinction Berlioz.
#
# POURQUOI CE FICHIER EXISTE. Un test d'extinction tue la distribution Ubuntu,
# donc toute session Claude qui servirait a l'observer. Le resultat doit donc
# etre lisible APRES coup. Cet observateur vit cote Windows, ecrit dans un
# fichier Windows, et survit a la mort de la distribution.
#
# CE QU'IL SONDE, ET POURQUOI PAS L'URL MOBILE. Il interroge
# http://localhost:8792/ et non http://100.74.235.36:8792/. Mesure du 31/07/2026 :
# depuis Windows, l'IP tailnet expire ("Le delai de l'operation a expire") parce
# qu'il n'y a pas de Tailscale sur Windows - le noeud tailnet vit A L'INTERIEUR
# de la distribution ("ls C:\Program Files\Tailscale" : introuvable). En
# revanche localhost:8792 repond 200 (meme mesure, meme jour) : WSL relaie le
# port depuis la distribution.
# BORNE DE CE QUE PROUVE CET INSTRUMENT : il prouve que Berlioz ecoute et
# repond du cote WSL. Il ne couvre PAS le trajet tailnet (tailscaled, qui vit
# dans la meme distribution). Le trajet tailnet se verifie depuis un noeud du
# tailnet, donc depuis le telephone de Matteo, une fois a la fin du run.
#
# CE QU'IL NE FAIT PAS, ET C'EST VOULU. Il n'ouvre AUCUN client WSL : ni
# "wsl.exe -e", ni shell. Un client maintiendrait la distribution en vie et
# l'instrument fabriquerait le resultat qu'il est cense mesurer. Les deux seuls
# appels sont une requete HTTP et "wsl.exe --list --running", qui est une
# commande de gestion.
# A VERIFIER SUR LE PREMIER RUN, non etabli a ce jour : que
# "wsl.exe --list --running" ne demarre pas la distribution. Le run lui-meme le
# dit - s'il la demarrait, le journal Linux montrerait un demarrage a chaque
# intervalle. Si c'est le cas, retirer l'appel et relancer.

param(
  # Etiquette du run. Convention : "temoin" pour la configuration NON corrigee
  # (elle doit rougir), "corrige" pour la configuration corrigee.
  [Parameter(Mandatory = $true)]
  [ValidateSet('temoin', 'corrige')]
  [string]$Label,

  [int]$DureeMinutes = 20,
  [int]$IntervalleSecondes = 5,
  [string]$Url = 'http://localhost:8792/',
  [string]$Distribution = 'Ubuntu'
)

$ErrorActionPreference = 'Stop'

$horodatage = (Get-Date).ToString('yyyyMMdd-HHmmss')
$sortie = Join-Path $env:USERPROFILE "berlioz-extinction-$Label-$horodatage.csv"
$fin = (Get-Date).AddMinutes($DureeMinutes)

# RAPATRIEMENT DES JOURNAUX DE CAPTURE, et pourquoi il se fait PENDANT le run.
# Les journaux de l'instrument de capture vivent dans la distribution, sous
# \\wsl.localhost. Or au moment ou le verdict se lit, la distribution est encore
# dans l'etat intermittent que le run vient de mesurer : ce chemin est
# injoignable la plupart du temps. Un verdict qui irait les chercher la-bas
# echouerait precisement quand on en a besoin, et afficherait "cause non
# separee" pour une raison qui n'a rien a voir avec la mesure.
# On les copie donc sur le disque Windows a chaque fois qu'on voit la
# distribution debout, sans exiger d'y arriver : c'est du mieux-disant, jamais
# une condition du run.
function Copier-Journaux {
  $source = '\\wsl.localhost\Ubuntu\var\log\'
  foreach ($n in @('berlioz-capture-arret.log', 'berlioz-capture-connexions.log')) {
    try {
      Copy-Item -Path ($source + $n) -Destination $env:USERPROFILE -Force -ErrorAction Stop
    }
    catch { }
  }
}

# EFFACER LES COPIES DU RUN PRECEDENT, avant d'en deposer de nouvelles. Une
# copie perimee ne se distingue pas d'une copie fraiche a la lecture : le
# verdict compterait les instances d'un run mort et separerait les causes sur
# une mesure qui ne decrit plus rien. Mieux vaut un journal absent, que le
# verdict sait signaler en refusant de trancher, qu'un journal faux qu'il
# croira.
foreach ($n in @('berlioz-capture-arret.log', 'berlioz-capture-connexions.log')) {
  Remove-Item -Path (Join-Path $env:USERPROFILE $n) -Force -ErrorAction SilentlyContinue
}

"instant;berlioz;detail;distribution" | Out-File -FilePath $sortie -Encoding utf8

Write-Host "Observateur demarre. Label : $Label"
Write-Host "Sortie : $sortie"
Write-Host "Fin prevue : $fin"
Write-Host "Laisser cette fenetre ouverte. Elle n'empeche pas Ubuntu de s'arreter."

$tour = 0

while ((Get-Date) -lt $fin) {
  $instant = (Get-Date).ToString('o')

  try {
    $r = Invoke-WebRequest -Uri $Url -TimeoutSec 3 -UseBasicParsing
    $etat = 'OK'
    $detail = $r.StatusCode
  }
  catch {
    $etat = 'KO'
    # Une seule ligne, sans point-virgule, pour ne pas casser le CSV.
    $detail = ($_.Exception.Message -replace '[\r\n;]', ' ').Trim()
  }

  try {
    $running = (& wsl.exe --list --running) -join ' '
    # wsl.exe rend de l'UTF-16 : on retire les octets nuls.
    $running = ($running -replace "`0", '')
    $distro = if ($running -match [regex]::Escape($Distribution)) { 'up' } else { 'down' }
  }
  catch {
    $distro = 'inconnu'
  }

  "$instant;$etat;$detail;$distro" | Out-File -FilePath $sortie -Append -Encoding utf8

  # Une tentative par minute quand la distribution est debout. Inutile de le
  # faire a chaque tour : ces fichiers ne changent pas assez vite pour le
  # justifier, et le dernier passage suffit.
  $tour++
  if ($distro -eq 'up' -and ($tour % 12 -eq 1)) { Copier-Journaux }

  Start-Sleep -Seconds $IntervalleSecondes
}

# Dernier passage, pour attraper l'etat final des journaux.
Copier-Journaux

Write-Host ""
Write-Host "Observateur termine. Releve : $sortie"
Write-Host "Double-cliquer maintenant 'Berlioz - VERDICT du test' sur le Bureau."

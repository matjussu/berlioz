# Gestion de la tache planifiee Berlioz-Reveil-WSL.
#
# Quatre gestes :
#   -Action etat        montre ce que porte la tache aujourd'hui
#   -Action appliquer   pose le correctif A + C (voir plus bas)
#   -Action suspendre   coupe le maintien, pour un wsl --shutdown volontaire
#   -Action reprendre   remet le maintien
#
# CE QUE "appliquer" CHANGE, et pourquoi chaque changement.
#   1. ExecutionTimeLimit passe a "aucune limite". La tache porte aujourd'hui
#      PT72H (releve du 31/07/2026). Comme le correctif fait vivre l'occurrence
#      aussi longtemps que la distribution, une limite a 72 heures couperait le
#      maintien tous les trois jours. Le retour se ferait dans les cinq minutes,
#      mais c'est une coupure evitable.
#   2. Un declencheur "a l'ouverture de session" est ajoute (option C). Il ne
#      corrige rien seul : il raccourcit le retour apres un redemarrage de
#      Windows, de cinq minutes a quelques secondes. Le declencheur toutes les
#      cinq minutes reste, c'est lui qui porte la reparation.
#
# CE QUE "appliquer" NE CHANGE PAS. Ni LogonType, ni RunLevel, ni le declencheur
# de repetition existant. Le trou "Windows demarre sans ouverture de session"
# reste ouvert et n'est pas traite ici.
#
# POURQUOI "suspendre" TUE AUSSI LES PROCESSUS. Desactiver la tache empeche les
# declenchements FUTURS mais ne touche pas l'occurrence deja en cours. Or c'est
# elle qui tient la distribution ouverte : sans la tuer, un wsl --shutdown
# resterait defait. Suspendre sans arreter ce qui tourne serait un geste qui
# rassure sans agir.

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('etat', 'appliquer', 'suspendre', 'reprendre')]
  [string]$Action,

  [string]$NomTache = 'Berlioz-Reveil-WSL'
)

$ErrorActionPreference = 'Stop'

function Get-Tache {
  try { Get-ScheduledTask -TaskName $NomTache -ErrorAction Stop }
  catch { throw "Tache introuvable : $NomTache" }
}

switch ($Action) {

  'etat' {
    $t = Get-Tache
    Write-Host "Tache      : $($t.TaskName)  [$($t.State)]"
    Write-Host "Action     : $($t.Actions[0].Execute) $($t.Actions[0].Arguments)"
    Write-Host "Limite     : $($t.Settings.ExecutionTimeLimit)"
    Write-Host "Instances  : $($t.Settings.MultipleInstances)"
    Write-Host "Ouverture  : $($t.Principal.LogonType)"
    Write-Host "Declencheurs :"
    foreach ($d in $t.Triggers) {
      Write-Host "  - $($d.CimClass.CimClassName)  debut=$($d.StartBoundary)  actif=$($d.Enabled)"
    }
    $procs = Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" |
      Where-Object { $_.CommandLine -like '*berlioz-reveil.vbs*' }
    Write-Host ""
    Write-Host "Maintien   : $(if ($procs) { "actif, $($procs.Count) processus" } else { 'AUCUN processus de maintien' })"
  }

  'appliquer' {
    $t = Get-Tache

    $reglages = $t.Settings
    # PT0S signifie "aucune limite" pour le Planificateur de taches.
    $reglages.ExecutionTimeLimit = 'PT0S'

    $declencheurs = @($t.Triggers)
    $dejaLogon = $declencheurs | Where-Object {
      $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger'
    }
    if (-not $dejaLogon) {
      $declencheurs += New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
      Write-Host "Declencheur a l'ouverture de session : ajoute."
    }
    else {
      Write-Host "Declencheur a l'ouverture de session : deja present, inchange."
    }

    Set-ScheduledTask -TaskName $NomTache -Trigger $declencheurs -Settings $reglages | Out-Null

    # On relit au lieu de faire confiance a l'appel. Un Set-ScheduledTask qui ne
    # leve pas d'exception n'est pas une preuve que le reglage a pris.
    $apres = Get-Tache
    $ok = $true
    if ($apres.Settings.ExecutionTimeLimit -ne 'PT0S') {
      Write-Host "ECHEC : la limite d'execution vaut $($apres.Settings.ExecutionTimeLimit), attendu PT0S."
      $ok = $false
    }
    if (-not ($apres.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' })) {
      Write-Host "ECHEC : le declencheur a l'ouverture de session est absent apres ecriture."
      $ok = $false
    }
    if (-not $ok) { exit 1 }

    Write-Host "Applique et relu : limite levee, declencheur d'ouverture present."
    Write-Host "Le maintien demarrera au prochain declenchement (5 min au plus)."
  }

  'suspendre' {
    Disable-ScheduledTask -TaskName $NomTache | Out-Null
    Stop-ScheduledTask -TaskName $NomTache -ErrorAction SilentlyContinue

    $tues = 0
    Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" |
      Where-Object { $_.CommandLine -like '*berlioz-reveil.vbs*' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $tues++ }

    $restants = @(Get-CimInstance Win32_Process -Filter "Name='wscript.exe'" |
      Where-Object { $_.CommandLine -like '*berlioz-reveil.vbs*' })

    if ($restants.Count -gt 0) {
      Write-Host "ECHEC : $($restants.Count) processus de maintien survivent. Un wsl --shutdown sera defait."
      exit 1
    }

    Write-Host "Suspendu. Tache desactivee, $tues processus de maintien arretes."
    Write-Host "Un wsl --shutdown ne sera plus defait. Penser a -Action reprendre."
  }

  'reprendre' {
    Enable-ScheduledTask -TaskName $NomTache | Out-Null
    Start-ScheduledTask -TaskName $NomTache
    Write-Host "Repris. Verifier avec -Action etat que le maintien est actif."
  }
}

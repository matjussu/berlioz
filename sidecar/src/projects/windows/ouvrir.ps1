# OUVRIR UN FICHIER DANS L'APPLICATION DU SYSTEME (ordre 2026-09-10-1908).
#
# POURQUOI CE SCRIPT EXISTE PLUTOT QU'UNE COMMANDE EN LIGNE.
#
# Le moteur tourne dans WSL et lance ce script par l'interop Windows. La forme
# precedente passait le chemin par une variable d'environnement, en copiant ce
# que fait la crate `open` 5.4.0 - sauf que cette crate tourne DEJA cote
# Windows. Mesure du 10/09/2026 : une variable posee par un process LINUX
# n'atteint PAS un process WINDOWS (seul ce que `WSLENV` declare traverse), donc
# `$env:OPEN_RS_TARGET` arrivait VIDE et Start-Process rendait :
#
#   « Impossible de valider l'argument sur le parametre FilePath. L'argument est
#     Null ou vide. »  exit 1
#
# Le chemin arrive donc ici en PARAMETRE LIE, type et obligatoire. PowerShell le
# traite comme une valeur, jamais comme du code : un nom de fichier portant une
# apostrophe ou un point-virgule ne peut pas devenir de la commande. C'est la
# propriete que garde le levier `open-chemin-concatene`.
#
# L'ECHEC DOIT ETRE DISCRIMINANT. `Start-Process` seul rend 0 meme quand il
# echoue (mesure du 18/08, skill /verifier-wsl geste 4). `$ErrorActionPreference
# = 'Stop'` plus un try/catch rendent un code distinct, mesure le 10/09 :
#   fichier existant   -> exit 0
#   fichier inexistant -> exit 3
#
# CE QUE CE SCRIPT NE PROUVE PAS, ET QU'IL NE FAUT PAS LUI FAIRE DIRE : un
# `exit 0` signifie que le lancement a ete ACCEPTE, pas qu'une fenetre est
# apparue a l'ecran. Le seul temoin d'affichage est l'inventaire des fenetres
# visibles cote Windows (EnumWindows sur le nom du fichier, releve avant), et il
# appartient a la recette.

param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$Cible
)

$ErrorActionPreference = 'Stop'

try {
  Start-Process -FilePath $Cible
  exit 0
} catch {
  # Le message part sur stderr : le moteur le remonte a l'ecran, au lieu de le
  # jeter comme avant. Un echec muet est indistinguable d'un succes.
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 3
}

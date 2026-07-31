' PREPARATION d'un test d'extinction Berlioz. A double-cliquer.
'
' CE QU'IL FAIT, DANS CET ORDRE :
'   1. copie l'observateur et le verdict depuis le depot vers le profil Windows
'   2. pose l'instrument qui capte QUI arrete la distribution, et verifie son
'      controle positif
'   3. ouvre la fenetre d'observation
'   4. dit a Matteo quoi faire ensuite
'
' POURQUOI IL COPIE LES SCRIPTS AU LIEU DE LES LANCER DEPUIS LE DEPOT. Le depot
' vit dans Ubuntu, accessible par \\wsl.localhost. Pendant le test, Ubuntu est
' arrete : ce chemin devient injoignable. Un observateur lance depuis la-bas
' risquerait de mourir avec ce qu'il observe. Il doit vivre sur le disque
' Windows.
'
' POURQUOI IL ATTEND LA FIN DE L'INSTALLATION DE LA CAPTURE (le True), mais
' n'attend PAS l'observateur (le False). L'installation doit rendre son code de
' sortie pour qu'on sache si le controle positif est passe. L'observateur, lui,
' tourne 20 minutes : l'attendre bloquerait ce script.
'
' CE QU'IL NE FAIT PAS : il ne declenche PAS l'extinction. C'est un autre
' fichier, et c'est voulu.

Option Explicit

Dim shell, fso, profil, depotWin, code, reponse
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

profil = shell.ExpandEnvironmentStrings("%USERPROFILE%")
depotWin = "\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\"

' --- 1. copier les scripts sur le disque Windows ---
On Error Resume Next
fso.CopyFile depotWin & "berlioz-observateur-extinction.ps1", profil & "\", True
fso.CopyFile depotWin & "berlioz-verdict-extinction.ps1", profil & "\", True
If Err.Number <> 0 Then
  MsgBox "Impossible de copier les scripts depuis Ubuntu." & vbCrLf & vbCrLf & _
         "Ubuntu est-il demarre ? Erreur : " & Err.Description, _
         vbCritical, "Berlioz - preparation"
  WScript.Quit 1
End If
On Error GoTo 0

' --- 2. poser l'instrument de capture, et exiger son controle positif ---
code = shell.Run("wsl.exe -d Ubuntu -u root -e " & _
  "/home/matteo_linux/projets/berlioz/scripts/berlioz-capture-installer.sh", 0, True)

If code <> 0 Then
  MsgBox "L'instrument de capture n'a pas pu etre pose (code " & code & ")." & vbCrLf & vbCrLf & _
         "Ne PAS lancer le test : sans lui, on ne saura pas qui arrete Ubuntu." & vbCrLf & _
         "Detail : \\wsl.localhost\Ubuntu\var\log\berlioz-capture-arret.log", _
         vbCritical, "Berlioz - preparation"
  WScript.Quit 1
End If

' --- 3. ouvrir la fenetre d'observation, visible et non bloquante ---
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -File """ & _
  profil & "\berlioz-observateur-extinction.ps1"" -Label temoin -DureeMinutes 20", 1, False

' --- 4. dire la suite ---
MsgBox _
  "Preparation terminee." & vbCrLf & vbCrLf & _
  "Une fenetre bleue vient de s'ouvrir : c'est l'observateur." & vbCrLf & _
  "NE PAS LA FERMER pendant 20 minutes." & vbCrLf & vbCrLf & _
  "MAINTENANT :" & vbCrLf & _
  "  1. double-cliquer 'TEST Berlioz - eteindre Ubuntu' sur le Bureau" & vbCrLf & _
  "  2. repondre Oui" & vbCrLf & _
  "  3. ne plus rien ouvrir : ni Ubuntu, ni terminal, ni Claude" & vbCrLf & _
  "  4. attendre que l'observateur affiche 'Observateur termine'" & vbCrLf & vbCrLf & _
  "Ce test doit ECHOUER. C'est normal : il mesure le defaut avant correction.", _
  vbInformation, "Berlioz - preparation"

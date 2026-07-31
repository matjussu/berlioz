' PREPARATION d'un test d'extinction Berlioz. A double-cliquer depuis le Bureau.
'
' CE QU'IL FAIT, DANS CET ORDRE :
'   1. rafraichit les trois raccourcis du Bureau depuis le depot
'   2. copie l'observateur et le verdict sur le disque Windows
'   3. LIT la configuration en place pour savoir quel run on joue
'   4. pose l'instrument qui capte qui arrete la distribution, et verifie qu'il
'      fonctionne vraiment
'   5. ouvre la fenetre d'observation avec la bonne etiquette
'   6. dit quoi faire ensuite
'
' POURQUOI IL DEDUIT L'ETIQUETTE AU LIEU DE LA DEMANDER. Ce fichier est lance
' deux fois : avant le correctif et apres. La difference tient a une etiquette,
' "temoin" ou "corrige". La faire taper serait la faire rater, au moment ou
' personne ne peut rattraper. Elle se LIT dans le fichier qui porte le
' correctif : la version corrigee tient la distribution ouverte avec
' "sleep infinity", l'ancienne non. On affiche ce qu'on a lu, pour que Matteo
' puisse dementir si ce n'est pas le run qu'il croit jouer.
'
' POURQUOI IL COPIE AU LIEU DE LANCER DEPUIS LE DEPOT. Le depot vit dans Ubuntu,
' accessible par \\wsl.localhost. Pendant et apres le test, Ubuntu est arrete ou
' intermittent : ce chemin devient injoignable. Tout ce qui doit servir pendant
' cette fenetre doit vivre sur le disque Windows. C'est aussi pourquoi les trois
' fichiers a double-cliquer sont sur le Bureau et pas dans le depot.
'
' CE QU'IL NE FAIT PAS : il ne declenche PAS l'extinction. C'est un autre
' fichier, et c'est voulu.

Option Explicit

Dim shell, fso, profil, bureau, depot, code, etiquette, quoi, contenu, flux, n
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

profil = shell.ExpandEnvironmentStrings("%USERPROFILE%")
bureau = shell.SpecialFolders("Desktop")
depot = "\\wsl.localhost\Ubuntu\home\matteo_linux\projets\berlioz\scripts\windows\"

' --- 1 et 2. rafraichir le Bureau et le disque Windows depuis le depot ---
' Rafraichir a chaque preparation evite que la copie du Bureau derive de la
' version du depot sans que personne ne le voie.
On Error Resume Next
For Each n In Array("Berlioz - PREPARER le test.vbs", _
                    "Berlioz - VERDICT du test.vbs", _
                    "Berlioz - RETIRER l'instrument de test.vbs")
  fso.CopyFile depot & n, bureau & "\", True
Next
fso.CopyFile depot & "berlioz-observateur-extinction.ps1", profil & "\", True
fso.CopyFile depot & "berlioz-verdict-extinction.ps1", profil & "\", True
If Err.Number <> 0 Then
  MsgBox "Impossible de copier les outils depuis Ubuntu." & vbCrLf & vbCrLf & _
         "Ubuntu est-il demarre ? Erreur : " & Err.Description, _
         vbCritical, "Berlioz - preparation"
  WScript.Quit 1
End If
On Error GoTo 0

' --- 3. lire la configuration en place ---
etiquette = "temoin"
quoi = "TEMOIN - configuration NON corrigee." & vbCrLf & _
       "Ce run DOIT echouer. C'est ce qui prouve que le test sait detecter le defaut."

If fso.FileExists(profil & "\berlioz-reveil.vbs") Then
  Set flux = fso.OpenTextFile(profil & "\berlioz-reveil.vbs", 1)
  contenu = ""
  If Not flux.AtEndOfStream Then contenu = flux.ReadAll
  flux.Close
  If InStr(contenu, "sleep infinity") > 0 Then
    etiquette = "corrige"
    quoi = "CORRIGE - le correctif de maintien est en place." & vbCrLf & _
           "Ce run doit REUSSIR : au moins 10 minutes sans coupure."
  End If
Else
  MsgBox "Introuvable : " & profil & "\berlioz-reveil.vbs" & vbCrLf & vbCrLf & _
         "C'est le fichier qui reveille Ubuntu. Sans lui, le test ne mesure rien." & vbCrLf & _
         "Ne pas continuer.", _
         vbCritical, "Berlioz - preparation"
  WScript.Quit 1
End If

' --- 4. poser l'instrument de capture, et exiger son controle positif ---
code = shell.Run("wsl.exe -d Ubuntu -u root -e " & _
  "/home/matteo_linux/projets/berlioz/scripts/berlioz-capture-installer.sh", 0, True)

If code <> 0 Then
  MsgBox "L'instrument de capture n'a pas pu etre pose (code " & code & ")." & vbCrLf & vbCrLf & _
         "Ne PAS lancer le test : sans lui, on ne saura pas qui arrete Ubuntu," & vbCrLf & _
         "et le verdict ne saura pas separer ses causes.", _
         vbCritical, "Berlioz - preparation"
  WScript.Quit 1
End If

' --- 5. ouvrir la fenetre d'observation ---
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -File """ & _
  profil & "\berlioz-observateur-extinction.ps1"" -Label " & etiquette & " -DureeMinutes 20", 1, False

' --- 6. dire la suite ---
MsgBox _
  "Run detecte : " & quoi & vbCrLf & vbCrLf & _
  "Si ce n'est pas le run attendu, fermer la fenetre bleue et le dire." & vbCrLf & _
  String(50, "-") & vbCrLf & vbCrLf & _
  "Une fenetre bleue vient de s'ouvrir : c'est l'observateur." & vbCrLf & _
  "NE PAS LA FERMER pendant 20 minutes." & vbCrLf & vbCrLf & _
  "MAINTENANT :" & vbCrLf & _
  "  1. double-cliquer 'TEST Berlioz - eteindre Ubuntu' sur le Bureau" & vbCrLf & _
  "  2. repondre Oui" & vbCrLf & _
  "  3. ne plus rien ouvrir : ni Ubuntu, ni terminal, ni Claude" & vbCrLf & _
  "  4. attendre que la fenetre bleue affiche 'Observateur termine'" & vbCrLf & _
  "  5. double-cliquer 'Berlioz - VERDICT du test' sur le Bureau", _
  vbInformation, "Berlioz - preparation"

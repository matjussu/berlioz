' VERDICT du dernier test d'extinction. A double-cliquer.
'
' CE QU'IL FAIT : il prend le releve le plus recent, quelle que soit son
' etiquette, passe le verdict dessus, et affiche le resultat en clair.
'
' POURQUOI IL CHOISIT LE FICHIER TOUT SEUL. Ce fichier est lu au moment ou
' Jarvis et Claudette sont morts et ou personne ne peut rattraper une faute de
' frappe. Chaque chose qu'il faudrait taper est une chose qui peut rater sans
' recours. Il affiche l'etiquette qu'il a lue, pour que le doute reste visible.
'
' CE QU'IL AFFICHE :
'   ECHEC     attendu au run 1, sur la configuration non corrigee. C'est la
'             preuve que le protocole sait detecter le defaut.
'   REUSSITE  attendu au run 2 seulement, apres correction.
'
' UN ECHEC AU RUN 1 EST LE BON RESULTAT. Une REUSSITE au run 1 est ce qui doit
' inquieter : elle voudrait dire que le protocole ne mesure pas ce qu'on croit.

Option Explicit

Dim shell, fso, profil, dossier, f, plusRecent, dateRecente, etiquette
Dim tmp, code, texte, flux, titre, icone

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
profil = shell.ExpandEnvironmentStrings("%USERPROFILE%")

' --- trouver le releve le plus recent ---
Set dossier = fso.GetFolder(profil)
dateRecente = 0
For Each f In dossier.Files
  If LCase(Left(f.Name, 20)) = "berlioz-extinction-t" _
     Or LCase(Left(f.Name, 20)) = "berlioz-extinction-c" Then
    If LCase(fso.GetExtensionName(f.Name)) = "csv" Then
      If f.DateLastModified > dateRecente Then
        dateRecente = f.DateLastModified
        Set plusRecent = f
      End If
    End If
  End If
Next

If dateRecente = 0 Then
  MsgBox "Aucun releve de test trouve dans " & profil & "." & vbCrLf & vbCrLf & _
         "Le test a-t-il ete lance ? La fenetre bleue doit avoir affiche" & vbCrLf & _
         "'Observateur termine' avant de venir ici.", _
         vbExclamation, "Berlioz - verdict"
  WScript.Quit 1
End If

If InStr(LCase(plusRecent.Name), "-temoin-") > 0 Then
  etiquette = "TEMOIN (configuration NON corrigee) - un ECHEC est le bon resultat"
Else
  etiquette = "CORRIGE (apres correction) - une REUSSITE est attendue"
End If

' --- passer le verdict, recuperer sa sortie et son code ---
tmp = fso.GetSpecialFolder(2) & "\berlioz-verdict.txt"

code = shell.Run("cmd.exe /c powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & _
  profil & "\berlioz-verdict-extinction.ps1"" -Fichier """ & plusRecent.Path & _
  """ > """ & tmp & """ 2>&1", 0, True)

texte = ""
If fso.FileExists(tmp) Then
  Set flux = fso.OpenTextFile(tmp, 1)
  If Not flux.AtEndOfStream Then texte = flux.ReadAll
  flux.Close
End If

If Trim(texte) = "" Then
  MsgBox "Le verdict n'a produit aucune sortie (code " & code & ")." & vbCrLf & vbCrLf & _
         "Ne pas conclure : ni REUSSITE ni ECHEC n'est etabli." & vbCrLf & _
         "Fichier lu : " & plusRecent.Name, _
         vbCritical, "Berlioz - verdict indisponible"
  WScript.Quit 1
End If

If code = 0 Then
  titre = "Berlioz - verdict : REUSSITE"
  icone = vbInformation
Else
  titre = "Berlioz - verdict : ECHEC"
  icone = vbExclamation
End If

MsgBox "Run lu : " & etiquette & vbCrLf & _
       "Fichier : " & plusRecent.Name & vbCrLf & _
       String(60, "-") & vbCrLf & vbCrLf & _
       texte, _
       icone, titre

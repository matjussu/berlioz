' RETRAIT de l'instrument de diagnostic pose pour le test d'extinction.
' A double-cliquer une fois les deux runs termines et les journaux relus.
'
' CE QU'IL RETIRE : l'unite systeme berlioz-capture-arret.service, qui enregistre
' qui demande l'arret de la distribution. C'est un instrument temporaire, pas une
' piece de Berlioz.
'
' CE QU'IL NE RETIRE PAS, ET POURQUOI : les journaux dans
' \\wsl.localhost\Ubuntu\var\log\berlioz-capture-*.log restent. Ce sont les
' traces du test ; les effacer reviendrait a jeter la mesure en meme temps que
' l'instrument.
'
' SI ON OUBLIE DE LANCER CE FICHIER : l'unite s'arrete d'elle-meme au bout de
' 30 minutes (RuntimeMaxSec). Elle redemarrerait toutefois a chaque demarrage de
' la distribution tant qu'elle est installee. Donc le retrait reste a faire.

Option Explicit

Dim shell, code
Set shell = CreateObject("WScript.Shell")

code = shell.Run("wsl.exe -d Ubuntu -u root -e " & _
  "/home/matteo_linux/projets/berlioz/scripts/berlioz-capture-installer.sh --retirer", 0, True)

If code = 0 Then
  MsgBox "Instrument de diagnostic retire." & vbCrLf & vbCrLf & _
         "Les journaux du test restent dans :" & vbCrLf & _
         "\\wsl.localhost\Ubuntu\var\log\berlioz-capture-arret.log" & vbCrLf & _
         "\\wsl.localhost\Ubuntu\var\log\berlioz-capture-connexions.log", _
         vbInformation, "Berlioz - retrait"
Else
  MsgBox "Le retrait a echoue (code " & code & ")." & vbCrLf & _
         "Ubuntu est-il demarre ?", _
         vbExclamation, "Berlioz - retrait"
End If

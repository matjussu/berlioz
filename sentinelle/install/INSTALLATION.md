# Installer la sentinelle (a faire par Matteo, pas automatiquement)

RIEN N'A ETE INSTALLE. Ce dossier ne contient que des gabarits et cette
notice. L'installation demande vos droits et modifie le demarrage de la
machine : elle doit etre une decision explicite, pas un effet de bord.

## Ce que fait la sentinelle

Elle surveille Roster et le relance s'il PLANTE. Elle ne le relance jamais
apres un arret volontaire, sinon vous ne pourriez plus l'eteindre. Elle
sert une page d'etat minimale, disponible meme quand Roster est mort -
c'est tout l'interet : le sauveur ne peut pas etre celui qui est tombe.

Elle ne sait faire que quatre choses : etat, demarrer, arreter, redemarrer.
Elle n'execute aucune commande arbitraire, sous aucun drapeau.

## Linux (systemd utilisateur)

    mkdir -p ~/.config/systemd/user
    cp roster-sentinelle.service ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now roster-sentinelle
    systemctl --user status roster-sentinelle

Pour qu'elle tourne sans session ouverte : `loginctl enable-linger $USER`.

## macOS (launchd)

Creer `~/Library/LaunchAgents/com.roster.sentinelle.plist` pointant vers
`node .../sentinelle/sentinel.mjs`, puis `launchctl load` ce fichier.

## Windows

Enregistrer une tache planifiee au demarrage de session, action
`node ...\sentinelle\sentinel.mjs`.

## Acces depuis le telephone

La page ecoute sur le port de `config.json` (8791 par defaut) et exige un
secret, y compris sur le reseau local : le WiFi n'est pas une frontiere de
confiance. Le secret est genere au premier lancement dans
`~/.roster-sentinelle/secret` (permissions 600).

    http://<adresse-du-poste>:8791/?s=<secret>

Depuis l'exterieur, passer par un tunnel prive et chiffre. Ne jamais
exposer ce port directement sur Internet.

## Desinstaller

    systemctl --user disable --now roster-sentinelle
    rm ~/.config/systemd/user/roster-sentinelle.service

Le dossier `~/.roster-sentinelle` contient l'etat et le secret ; il peut
etre supprime a la main.

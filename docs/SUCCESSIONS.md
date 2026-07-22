# Successions de garanties

Une garantie livree ne disparait pas du registre. Quand elle devient fausse -
parce qu'on a livre ce qu'elle interdisait - elle est REMPLACEE, et la
substitution est ecrite ici : quand, par quoi, pourquoi, **et ce qu'on a
perdu**.

Sans cette trace, un assouplissement se relit six mois plus tard comme une
amelioration. On ne peut pas juger un relachement qu'on ne sait plus avoir
fait.

**Ce fichier n'est pas de la discipline.** `sidecar/test-falsification.mjs`
refuse de tourner si un identifiant de garantie a disparu du registre sans
entree ici. Une regle qui depend de la memoire de celui qui la suit n'est pas
une regle.

---

## MOB-LECTURE -> MOB-CLOTURE

- **Date** : 2026-07-22
- **Remplacee** : `MOB-LECTURE` - "la vue mobile n'a aucune route d'ecriture"
- **Remplacante** : `MOB-CLOTURE` - "tout ce que la vue mobile expose est
  classe LECTURE ou ACTION, et rien d'autre n'est joignable"
- **Test** : `sidecar/test-mobile.mjs` -> `sidecar/test-mobile-cloture.mjs`
- **Sabotages** : `mobile-open-writes` (retire) -> `mobile-verbe-hors-manifeste`,
  `mobile-niveau-absent-ouvre`, `mobile-jeton-lecture-agit`,
  `mobile-champ-inconnu-ignore`, `mobile-appairage-elargi`

### Pourquoi

Matteo a demande quatre gestes a distance : eteindre un agent, le rallumer,
modifier son modele ou son nom, repondre a une approbation. MOB-LECTURE
devient litteralement fausse le jour ou le premier est livre. La garder aurait
produit un vecteur rougissant pour de bonnes raisons, qu'on aurait "repare" en
le vidant - et qui aurait fini par ne plus rien dire tout en ayant l'air de
veiller.

### CE QU'ON PERD

MOB-LECTURE tenait par **NON-EXISTENCE** : la table de routes ne contenait que
des lectures, aucune methode d'ecriture n'etait cablee. On ne peut pas mal
utiliser ce qui n'existe pas. C'est la forme de garantie la plus solide qui
soit, et elle est detruite volontairement.

MOB-CLOTURE tient par **ENUMERATION**, ce qui est structurellement plus
faible : il faut que quelque chose reste exhaustif dans le temps. Une
enumeration verifie la coherence de ce qui est declare ; elle ne juge pas le
contenu de ce qu'on y declare.

Contreparties adoptees pour compenser, aucune ne rendant la force perdue :

- la cloture est verifiee **au demarrage** (le serveur ne se leve pas si un
  handler n'est pas classe, ou l'inverse) - un manque empeche, il ne teinte
  pas ;
- le classement est **deny-by-default** aux deux etages : route sans niveau
  reconnu -> ACTION ; champ d'agent non marque "confort" -> DROITS ;
- la classe la plus permissive (joignable **sans jeton**) est de **cardinalite
  figee**, confrontee a une liste litterale ecrite dans le test - et chacun de
  ses membres porte une **justification ecrite**, exigee mecaniquement ;
- **cinq** sabotages la ou il y en avait un.

### Ce que la succession NE couvre pas

`acces-sans-jeton-distant` en contexte reellement distant reste ouvert dans
`NON-VERIFIE.md`. MOB-CLOTURE porte sur ce qui est joignable, pas sur d'ou.

### Note sur le sabotage retire

`mobile-open-writes` est **retire**, pas orphelin : il cassait une propriete
qui n'existe plus. C'est la seule des trois issues acceptables pour un
sabotage sans garantie (ecrire le cas / retirer le levier / le supprimer pour
faire taire l'avertissement). La troisieme reste le pire choix, et ce n'est pas
celle-ci : la garantie a ete remplacee, pas l'avertissement fait taire.

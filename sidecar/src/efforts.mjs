// Grammaire du niveau de reflexion (effort), ISOLEE dans son propre module.
//
// Pourquoi un module a part plutot qu'une constante du superviseur : importer
// le superviseur le DEMARRE (il se lance au chargement). Un vecteur "a sec"
// qui vient y chercher une constante ferait donc tourner un vrai superviseur
// sur le vrai espace de travail - un test qui touche la production n'est plus
// un test a sec. Ce module n'a aucun effet de bord : on peut l'importer
// depuis n'importe ou, y compris depuis un test.
//
// Ceci est la grammaire du champ (ce qu'on accepte d'ECRIRE), PAS la verite
// sur ce qu'un modele sait faire : cette derniere se lit a l'execution via
// `supportedModels()` du SDK. Une table de capacites figee ici perimerait au
// prochain modele.
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

// Types du module « projet absent ». Meme patron que fenetres-quota.d.mts et
// status-agent.d.mts : le module reste en .mjs pour etre chargeable par node
// (le sidecar) ET par le navigateur, et sa declaration vit a cote.
//
// CE FICHIER MANQUAIT, et son absence a casse le build (01/08). `npm run build`
// vaut `tsc && vite build` : sans declaration, TS7016 sur les deux ecrans qui
// importent le module, donc la compilation echoue. Le lot qui a introduit
// `non-classe.mjs` a ete verifie par les tests et par les vecteurs, jamais par
// le build - et aucun des deux ne compile le TypeScript. Une suite verte peut
// etre aveugle a l'etape qui produit l'artefact.

/** Valeur portee par un ordre qui ne declare aucun projet. Jamais un slug reel. */
export declare const NON_CLASSE: "__non-classe__";

/** Vrai pour la valeur reservee, mais aussi pour null, undefined et "". */
export declare function estNonClasse(projet: string | null | undefined): boolean;

/**
 * Ce qu'un ECRAN doit dire du projet d'un ordre. `null` = rien a dire.
 * Rend la valeur reservee invisible a l'utilisateur.
 */
export declare function libelleProjet(projet: string | null | undefined): string | null;

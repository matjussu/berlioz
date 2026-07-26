// LEVIER DE SABOTAGE UI - reserve aux vecteurs verify (miroir cote navigateur de
// sidecar/src/sabotage.mjs).
//
// Principe (incident du 2026-07-20, generalise a l'UI) : une garantie doit
// prouver qu'elle sait ECHOUER. Le pont Conformite garantit que l'ecran REND
// fidelement le verdict du moteur (rouge pour une divergence, gris pour un non
// mesure). Cette garantie de RENDU doit donc pouvoir etre CASSEE a la demande :
// on force le rendu a afficher "match" partout, et le vecteur verify
// (verify/pont-visibilite-ui.verif.mjs) DOIT alors ROUGIR - la divergence
// injectee apparait faussement verte a l'ecran. Si le vecteur restait vert avec
// ce levier actif, il ne mesurerait pas le RENDU reel, seulement le moteur.
//
// C'est "prove the proof" applique a la couche UI : sans levier, l'ecran est
// honnete ; avec levier, il ment, et le test le voit.
//
// ACTIF UNIQUEMENT si la cle localStorage `roster:ui-sabotage` est posee (le
// harnais verify la pose via initStorage avant chargement de la page). Inerte
// partout ailleurs : aucun effet en production, ou la cle n'existe pas.

const SABOTAGES_UI = {
  "pont-ui-tout-vert":
    "le rendu du verdict affiche 'match' quel que soit le verdict moteur (casse la fidelite du rendu)",
  // L'horloge epinglable (lib/horloge.ts) est INERTE hors harnais par
  // construction : sans la cle, elle rend Date.now(). C'est une garantie
  // STRUCTURELLE, donc non falsifiable telle quelle - et une garantie qu'on ne
  // sait pas casser est une garantie qu'on ne sait pas mesurer. Ce levier lui
  // retire son caractere structurel : sous ce reglage, une epoque fixe est
  // servie MEME sans cle, comme le ferait un epinglage qui aurait fuit en
  // production. Le vecteur doit alors rougir.
  "horloge-epinglee-en-production":
    "l'horloge de test cesse d'exiger la cle du harnais : un ecran qui doit afficher l'heure reelle sert l'heure du test",
} as const;

export type UiSabotage = keyof typeof SABOTAGES_UI;

// Lu UNE FOIS au chargement du module (comme sabotage.mjs) : un levier ne doit
// pas s'activer/desactiver en cours de vie de la page, sinon le rendu deviendrait
// non deterministe pendant un meme run de test.
const active: ReadonlySet<string> = (() => {
  try {
    if (typeof localStorage === "undefined") return new Set();
    const raw = localStorage.getItem("roster:ui-sabotage") ?? "";
    return new Set(raw.split(",").map((s) => s.trim()).filter(Boolean));
  } catch {
    // localStorage indisponible (SSR, sandbox) : aucun sabotage, comportement prod.
    return new Set();
  }
})();

export function uiSabotaged(name: UiSabotage): boolean {
  return active.has(name);
}

/** L'horloge est-elle forcee hors harnais ? Isole pour que lib/horloge.ts n'ait
 *  pas a connaitre le vocabulaire des sabotages. */
export function sabotageHorlogeActif(): boolean {
  return active.has("horloge-epinglee-en-production");
}

/** Trace visible : un run sabote ne doit jamais passer pour un run normal. */
export function activeUiSabotages(): string[] {
  return [...active];
}

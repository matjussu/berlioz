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

/** Trace visible : un run sabote ne doit jamais passer pour un run normal. */
export function activeUiSabotages(): string[] {
  return [...active];
}

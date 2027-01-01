// Un texte brut qui se lit dans la police de lecture, sauf ce qui ne tient qu'en chasse fixe : un
// tableau, un bloc de code. Rien n'est interprété ni retiré.

export type Morceau = { texte: string; fixe: boolean };

const CLOTURE = /^\s*(```|~~~)/;
const TABLEAU = /^\s*[|+│├└┌]/;
const RETRAIT = /^(?: {4,}|\t)(?![-*+] |\d+[.)] )\S/;

export function morceaux(texte: string): Morceau[] {
  const suite: Morceau[] = [];
  let cloture: string | null = null;
  for (const ligne of texte.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const borne = CLOTURE.exec(ligne)?.[1];
    const fixe = cloture !== null || !!borne || TABLEAU.test(ligne) || RETRAIT.test(ligne);
    if (borne) cloture = cloture === null ? borne : cloture === borne ? null : cloture;
    const avant = suite[suite.length - 1];
    if (avant?.fixe === fixe) avant.texte += ligne;
    else suite.push({ texte: ligne, fixe });
  }
  return suite;
}

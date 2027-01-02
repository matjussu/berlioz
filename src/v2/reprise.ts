// Après une mise à jour de Berlioz, la page ouverte est encore l'ancienne. Elle se recharge une fois, quand
// l'utilisateur n'y fait rien, et retrouve ce que l'adresse et la mémoire des fiches ne disent pas.

import type { Alerte } from "./avis";
import type { Demande } from "./FicheAgent";
import type { EtatService } from "./types";

/** Rend une fonction qui dit si le service a changé depuis la première version vue par cette page. Une page
 *  rechargée repart de la version du moment : elle ne peut pas se recharger en boucle. */
export function suivreVersion() {
  let premiere: string | null = null;
  return ({ version, commit }: Pick<EtatService, "version" | "commit">): boolean => {
    const vue = `${version} ${commit ?? ""}`;
    premiere ??= vue;
    return vue !== premiere;
  };
}

/** Ni touche ni clic depuis ce temps-là : ce qui est tapé dans un terminal est parti au service. */
export const CALME_MS = 2000;

/** Un texte commencé, même si le champ n'a plus le focus, ou un fichier qu'on lit. `data-garde` : le service a déjà ce texte. */
export const enCours = (): boolean =>
  !!document.querySelector("dialog[open]") ||
  [...document.querySelectorAll<HTMLInputElement>("input:not([type=checkbox], [data-garde]), textarea, select")].some((c) => c.value.trim() !== "" && !c.closest(".v2-terminal"));

const CLE = "berlioz.v2.reprise";
type Reprise = { lue: Demande | null; alerte: Alerte | null };

export function recharger(r: Reprise): void {
  sessionStorage.setItem(CLE, JSON.stringify(r));
  window.location.reload();
}

/** Ce que la page a laissé en se rechargeant, une seule fois ; null à une ouverture ordinaire. */
export function reprendre(): Reprise | null {
  const brut = sessionStorage.getItem(CLE);
  sessionStorage.removeItem(CLE);
  return brut ? (JSON.parse(brut) as Reprise) : null;
}

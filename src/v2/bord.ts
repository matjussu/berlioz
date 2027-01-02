// Le bord de la fiche ouverte sur l'accueil. La fiche vient par-dessus, rien ne bouge dessous : ce que son
// bord couperait se réduit ou se cache, à la même place.

import { useEffect, useLayoutEffect, useRef } from "react";

/** La place d'une pastille réduite à son carré, dans la colonne de l'état. */
const CARRE = 16;
/** Un lien se voit entier ou pas. Une carte du ciel aussi, sauf si sa première rubrique tient : elle passe alors dessous. */
const ENTIERS = ".rk-reglette-lien, .rk-ciel-carte";

/** `cache` dit ce que les fiches prennent à droite d'une page large de `dispo`. */
export function useBord(cache: (dispo: number) => number) {
  const page = useRef<HTMLElement>(null);
  const suivre = useRef(() => {});
  suivre.current = () => {
    const el = page.current;
    if (!el) return;
    const { left, right, width } = el.getBoundingClientRect();
    const pris = cache(width);
    const bord = pris ? right - pris : Infinity;
    el.toggleAttribute("data-bord", pris > 0);
    el.style.setProperty("--vu", `${Math.round(bord === Infinity ? width : bord - left)}px`);
    const coupe = (e: Element | null) => {
      const b = e?.getBoundingClientRect();
      return !!b && b.width > 0 && b.left < bord && b.right > bord + 1;
    };
    for (const e of el.querySelectorAll(ENTIERS)) e.toggleAttribute("data-coupe", coupe(e.querySelector(":scope.v2-jour > section") ?? e));
    const liste = el.querySelector<HTMLElement>(".v2-lignes");
    const etat = liste?.querySelector(".v2-ligne-etat");
    if (!liste || !etat) return;
    if (!coupe(etat)) liste.removeAttribute("data-etats");
    else liste.dataset.etats = etat.getBoundingClientRect().left + CARRE > bord ? "caches" : "reduits";
  };
  useLayoutEffect(() => suivre.current());
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const relire = () => suivre.current();
    const taille = new ResizeObserver(relire);
    taille.observe(el);
    // La piste des liens défile.
    el.addEventListener("scroll", relire, { capture: true, passive: true });
    void document.fonts.ready.then(relire);
    return () => {
      taille.disconnect();
      el.removeEventListener("scroll", relire, { capture: true });
    };
  }, []);
  return page;
}

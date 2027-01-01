// Le clavier : où va le focus quand ce qui le portait disparaît, et Échap pour renoncer.

import { useEffect, useRef, type KeyboardEvent } from "react";

export const focusPerdu = () => !document.activeElement || document.activeElement === document.body;

/** Quand `ouvert` retombe et que le focus est parti avec, il revient sur l'élément donné. */
export function useRetour<T extends HTMLElement>(ouvert: boolean) {
  const ref = useRef<T>(null);
  const avant = useRef(ouvert);
  useEffect(() => {
    if (avant.current && !ouvert && focusPerdu()) ref.current?.focus();
    avant.current = ouvert;
  }, [ouvert]);
  return ref;
}

/** Tab passe ce que la fiche ouverte cache : le focus y serait invisible. Le temps de ce Tab seulement. */
export function passerLeCache(e: KeyboardEvent<HTMLElement>) {
  const bord = e.key === "Tab" && e.currentTarget.querySelector(".v2-dock")?.getBoundingClientRect().left;
  if (!bord) return;
  // Tout, pas seulement les boutons : une liste qui défile prend aussi le focus.
  const caches = [...e.currentTarget.querySelectorAll<HTMLElement | SVGElement>("main *")]
    .filter((x) => x !== document.activeElement && !x.hasAttribute("inert") && x.getBoundingClientRect().left >= bord);
  caches.forEach((x) => x.setAttribute("inert", ""));
  window.setTimeout(() => caches.forEach((x) => x.removeAttribute("inert")));
}

/** Échap renonce à ce geste-ci, et à lui seul. */
export const surEchap = (renoncer: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  e.preventDefault();
  e.stopPropagation();
  renoncer();
};

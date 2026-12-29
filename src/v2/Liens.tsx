// La barre de liens sous le ciel, et le bouton qui ouvre un agent, toujours visible
// à droite. Les liens viennent des réglages du service, et de rien d'autre.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconeProvider } from "@/components/roster/icones-provider";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import { adresse } from "./adresse";
import { logoDe } from "./logos";
import type { Lien } from "./types";

export function Liens({ liens, onAjouter, children }: { /** null : ils ne se lisent pas. undefined : pas encore lus. */ liens: Lien[] | null | undefined; onAjouter: () => void; children: ReactNode }) {
  const piste = useRef<HTMLDivElement>(null);
  const [reste, setReste] = useState({ avant: false, apres: false });

  useEffect(() => {
    const el = piste.current;
    if (!el) return;
    const mesurer = () =>
      setReste({ avant: el.scrollLeft > 1, apres: el.scrollLeft < el.scrollWidth - el.clientWidth - 1 });
    mesurer();
    el.addEventListener("scroll", mesurer, { passive: true });
    const taille = new ResizeObserver(mesurer);
    taille.observe(el);
    return () => {
      el.removeEventListener("scroll", mesurer);
      taille.disconnect();
    };
  }, [liens]);

  const pager = (sens: 1 | -1) => piste.current?.scrollBy({ left: sens * piste.current.clientWidth * 0.85 });

  return (
    <nav aria-label="Links" className="rk-reglette">
      {!!liens?.length && <span className="rk-reglette-etiquette rk-libelle-fort v2-liens-titre">Links</span>}
      <div ref={piste} className="rk-reglette-piste">
        {liens === null && <p role="alert" className="v2-refus self-center px-4">Links aren't available.</p>}
        {(liens ?? []).map((l) => {
          if (!adresse(l.url)) return null;
          const logo = logoDe(l.url);
          return (
            <button key={l.url} type="button" title={l.url} onClick={() => void ouvrirDehors(l.url)} className="rk-reglette-lien">
              {logo && <IconeProvider provider={logo} taille={14} />}
              <span>{l.nom}</span>
            </button>
          );
        })}
        {liens && (
          <button type="button" data-action="ajouter-lien" aria-label="Add a link" onClick={onAjouter} className="rk-reglette-lien v2-lien-ajout">
            <span aria-hidden className="v2-plus">+</span>
            <span>Link</span>
          </button>
        )}
      </div>
      <div className="rk-reglette-controles">
        {reste.avant && (
          <button type="button" aria-label="See the previous links" className="rk-reglette-chevron" onClick={() => pager(-1)}>
            ‹
          </button>
        )}
        {reste.apres && (
          <button type="button" aria-label="See the other links" className="rk-reglette-chevron" onClick={() => pager(1)}>
            ›
          </button>
        )}
        {children}
      </div>
    </nav>
  );
}

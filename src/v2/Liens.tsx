// La barre de liens sous le ciel, et le bouton qui ouvre un agent, toujours visible
// à droite. Les liens viennent des réglages du service ; les logos, du dictionnaire
// de l'app actuelle, reconnus à l'adresse.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconeProvider } from "@/components/roster/icones-provider";
import { LIENS_UTILES } from "@/lib/liens-utiles.mjs";
import { ouvrirDehors } from "@/lib/ouvrir-dehors";
import type { Lien } from "./types";

const adresse = (url: string): URL | null => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
};
const LOGOS = new Map(LIENS_UTILES.map((l) => [adresse(l.url)?.host, l.icone]));

export function Liens({ liens, children }: { liens: Lien[] | null; children: ReactNode }) {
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
    <nav aria-label="Liens" className="rk-reglette">
      {!!liens?.length && <span className="rk-reglette-etiquette rk-libelle-fort v2-liens-titre">Liens</span>}
      <div ref={piste} className="rk-reglette-piste">
        {(liens ?? []).map((l) => {
          const u = adresse(l.url);
          if (!u) return null;
          const logo = LOGOS.get(u.host);
          return (
            <button key={l.url} type="button" title={l.url} onClick={() => void ouvrirDehors(l.url)} className="rk-reglette-lien">
              {logo && <IconeProvider provider={logo} taille={14} />}
              <span>{l.nom}</span>
            </button>
          );
        })}
      </div>
      <div className="rk-reglette-controles">
        {reste.avant && (
          <button type="button" aria-label="Voir les liens précédents" className="rk-reglette-chevron" onClick={() => pager(-1)}>
            ‹
          </button>
        )}
        {reste.apres && (
          <button type="button" aria-label="Voir les autres liens" className="rk-reglette-chevron" onClick={() => pager(1)}>
            ›
          </button>
        )}
        {children}
      </div>
    </nav>
  );
}

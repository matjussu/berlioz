// Un dossier à donner : son chemin se tape, ou se choisit en parcourant les dossiers.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { court } from "./chemin";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import type { Dossiers } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

type Prise = Pick<Service, "client" | "liaison">;

/** Le dossier montré est le dossier choisi : entrer dans l'un remplit le champ. */
function Parcours({ service, depart, onChoisir }: { service: Prise; depart: string; onChoisir: (chemin: string) => void }) {
  const [chemin, setChemin] = useState(depart);
  const { valeur, erreur } = useLecture<Dossiers>(service, "dossiers.lister", JSON.stringify(chemin ? { chemin } : {}));
  // Un chemin tapé que le service ne montre pas : on repart du dossier personnel.
  useEffect(() => {
    if (erreur && !valeur) setChemin("");
  }, [erreur, valeur]);
  // Entrer dans un dossier remplace la liste : le focus passe au premier de la nouvelle.
  const cadre = useRef<HTMLDivElement>(null);
  const la = valeur?.chemin;
  useEffect(() => {
    if (chemin && la === chemin && focusPerdu()) cadre.current?.querySelector<HTMLElement>("[data-dossier], [data-action]")?.focus();
  }, [la, chemin]);
  const aller = (vers: string) => {
    setChemin(vers);
    onChoisir(vers);
  };
  return (
    <div ref={cadre} className="v2-parcours" data-parcours={valeur?.chemin}>
      {valeur && (
        <header>
          <span title={valeur.chemin}>{court(valeur.chemin)}</span>
          {valeur.parent && (
            <button type="button" data-action="dossier-parent" onClick={() => aller(valeur.parent!)} className="v2-lien">
              parent folder
            </button>
          )}
        </header>
      )}
      {erreur && <p role="alert" className="v2-refus">{erreur}</p>}
      {valeur?.dossiers.length === 0 && <p className="v2-rien">No folders inside.</p>}
      <ul>
        {valeur?.dossiers.map((nom) => (
          <li key={nom}>
            <button type="button" data-dossier={nom} title={nom} onClick={() => aller(`${valeur.chemin}/${nom}`)}>
              {nom}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChampDossier({ service, libelle, valeur, onValeur, exemple, autoFocus, garde, children }: {
  service: Prise;
  libelle: string;
  valeur: string;
  onValeur: (chemin: string) => void;
  exemple: string;
  autoFocus?: boolean;
  /** Ce chemin est déjà celui que le service garde : rien n'est à perdre. */
  garde?: boolean;
  /** Les boutons du formulaire, entre le champ et les dossiers. */
  children: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRetour<HTMLButtonElement>(ouvert);
  return (
    <>
      <label className="v2-reglage" data-champ="dossier">
        <span className="v2-etiquette">{libelle}</span>
        <input autoFocus={autoFocus} data-garde={garde ? "" : undefined} value={valeur} onChange={(e) => onValeur(e.target.value)} spellCheck={false} placeholder={exemple} className="rk-champ" />
      </label>
      <button ref={bouton} type="button" data-action="parcourir" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)} className="rk-btn-2">
        Browse
      </button>
      {children}
      {ouvert && (
        <div className="v2-parcours-cadre" onKeyDown={surEchap(() => setOuvert(false))}>
          <Parcours service={service} depart={valeur.trim()} onChoisir={onValeur} />
        </div>
      )}
    </>
  );
}

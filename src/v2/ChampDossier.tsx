// Un dossier à donner : son chemin se tape, ou se choisit en parcourant les dossiers.

import { useEffect, useState, type ReactNode } from "react";
import { court } from "./chemin";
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
  const aller = (vers: string) => {
    setChemin(vers);
    onChoisir(vers);
  };
  return (
    <div className="v2-parcours" data-parcours={valeur?.chemin}>
      {valeur && (
        <header>
          <span title={valeur.chemin}>{court(valeur.chemin)}</span>
          {valeur.parent && (
            <button type="button" data-action="dossier-parent" onClick={() => aller(valeur.parent!)} className="v2-lien">
              dossier parent
            </button>
          )}
        </header>
      )}
      {erreur && <p role="alert" className="v2-refus">{erreur}</p>}
      {valeur?.dossiers.length === 0 && <p className="v2-rien">Aucun sous-dossier.</p>}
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

export function ChampDossier({ service, libelle, valeur, onValeur, exemple, autoFocus, children }: {
  service: Prise;
  libelle: string;
  valeur: string;
  onValeur: (chemin: string) => void;
  exemple: string;
  autoFocus?: boolean;
  /** Les boutons du formulaire, entre le champ et les dossiers. */
  children: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <label className="v2-reglage" data-champ="dossier">
        <span className="v2-etiquette">{libelle}</span>
        <input autoFocus={autoFocus} value={valeur} onChange={(e) => onValeur(e.target.value)} spellCheck={false} placeholder={exemple} className="rk-champ" />
      </label>
      <button type="button" data-action="parcourir" aria-expanded={ouvert} onClick={() => setOuvert((v) => !v)} className="rk-btn-2">
        Parcourir
      </button>
      {children}
      {ouvert && <Parcours service={service} depart={valeur.trim()} onChoisir={onValeur} />}
    </>
  );
}

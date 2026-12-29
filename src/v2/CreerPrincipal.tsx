// Créer l'agent principal, tant qu'il n'existe pas. Son nom et son dossier ne changent
// plus ensuite : c'est ici qu'ils se choisissent.

import { useState, type FormEvent } from "react";
import { ChampDossier } from "./ChampDossier";
import type { Reglages } from "./types";
import type { Service } from "./useService";

export type Principal = { nom: string; dossier: string };

export function CreerPrincipal({ service, principal, onCreer, onAnnuler }: {
  service: Pick<Service, "client" | "liaison">;
  /** Ce que disent les réglages. */
  principal: Reglages["principal"];
  /** Rend la raison d'un refus, ou null. */
  onCreer: (p: Principal) => Promise<string | null>;
  onAnnuler?: () => void;
}) {
  const [nom, setNom] = useState(principal?.nom ?? "");
  const [dossier, setDossier] = useState(principal?.dossier ?? "");
  const [refus, setRefus] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const creer = async (e: FormEvent) => {
    e.preventDefault();
    if (enCours) return;
    setEnCours(true);
    setRefus(await onCreer({ nom: nom.trim(), dossier: dossier.trim() }));
    setEnCours(false);
  };
  return (
    <form onSubmit={(e) => void creer(e)} data-creer-principal="" className="v2-champs">
      <label className="v2-reglage" data-champ="nom">
        <span className="v2-etiquette">Nom</span>
        <input autoFocus={!!onAnnuler} value={nom} onChange={(e) => setNom(e.target.value)} spellCheck={false} placeholder="principal" className="rk-champ" />
      </label>
      <ChampDossier service={service} libelle="Dossier" valeur={dossier} onValeur={setDossier} exemple="Le dossier de Berlioz">
        <button type="submit" disabled={enCours} className="rk-btn-2 v2-btn-plein">
          {enCours ? "Création…" : "Créer l'agent principal"}
        </button>
        {onAnnuler && (
          <button type="button" onClick={onAnnuler} className="rk-btn-2">
            Annuler
          </button>
        )}
      </ChampDossier>
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
    </form>
  );
}

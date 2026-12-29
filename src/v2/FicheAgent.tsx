// La fiche d'un agent : qui il est, où il en est, et son terminal.

import { useRef, useState } from "react";
import { AgentAvatar } from "@/components/roster/AgentAvatar";
import { NonMesure } from "@/components/roster/NonMesure";
import { LIBELLE_TYPE, equipiersDe, libelleModele } from "./agents";
import { PuceEtat, cadreAvatar } from "./PuceEtat";
import { Terminal, type PriseTerminal } from "./Terminal";
import type { Service } from "./useService";
import type { FicheAgent as Agent, Jauge } from "./types";

type Onglet = "terminal" | "mission" | "courrier" | "capot";

const ONGLETS: { id: Onglet; libelle: string; bientot?: string }[] = [
  { id: "terminal", libelle: "Terminal" },
  { id: "mission", libelle: "Mission", bientot: "La fiche de mission arrive." },
  { id: "courrier", libelle: "Courrier", bientot: "Le courrier de l'agent arrive." },
  { id: "capot", libelle: "Sous le capot", bientot: "Ce qui définit cet agent arrive." },
];

function Equipiers({ equipiers, onOuvrir }: { equipiers: Agent[]; onOuvrir: (nom: string) => void }) {
  if (equipiers.length === 0) return <p className="v2-equipiers-vide">Aucun équipier.</p>;
  return (
    <ul className="v2-equipiers">
      {equipiers.map((e) => (
        <li key={e.nom}>
          <button type="button" onClick={() => onOuvrir(e.nom)} className="v2-equipier">
            <AgentAvatar slug={e.nom} taille={24} etat={cadreAvatar(e.etat)} />
            <span className="v2-equipier-nom">{e.nom}</span>
            <PuceEtat etat={e.etat} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Pied({
  jauge,
  actif,
  onCommande,
}: {
  jauge: Jauge | null | undefined;
  actif: boolean;
  onCommande: (c: string) => void;
}) {
  const pct = jauge?.contexte_pct;
  const modele = libelleModele(jauge);
  return (
    <div className="v2-pied">
      <div>
        <span className="v2-etiquette">Contexte</span>
        <span className="v2-pied-valeur">
          {pct == null ? (
            <NonMesure quoi="Contexte" />
          ) : (
            <>
              <span aria-hidden className="v2-jauge">
                <i style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }} />
              </span>
              <span data-chiffre="contexte">{Math.round(pct)} %</span>
            </>
          )}
          <button type="button" disabled={!actif} onClick={() => onCommande("/context")} className="v2-lien">
            détail
          </button>
        </span>
      </div>
      <div>
        <span className="v2-etiquette">Modèle</span>
        <span className="v2-pied-valeur">
          <span data-chiffre="modele" className="truncate">
            {modele ?? <NonMesure quoi="Modèle" />}
          </span>
          <button type="button" disabled={!actif} onClick={() => onCommande("/model")} className="v2-lien">
            changer
          </button>
        </span>
      </div>
    </div>
  );
}

export function FicheAgent({
  agent,
  agents,
  service,
  onOuvrir,
  onFermer,
}: {
  agent: Agent;
  agents: Agent[];
  service: Service;
  onOuvrir: (nom: string) => void;
  onFermer: () => void;
}) {
  const [onglet, setOnglet] = useState<Onglet>("terminal");
  const [voirEquipiers, setVoirEquipiers] = useState(false);
  const [geste, setGeste] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  const refTerminal = useRef<PriseTerminal>(null);

  const equipiers = equipiersDe(agents, agent.nom);
  const arrete = agent.etat === "eteint" || agent.etat === "interrompu";

  const basculer = async () => {
    setGeste(true);
    await (arrete ? service.rallumer(agent.nom) : service.eteindre(agent.nom));
    setGeste(false);
  };

  const commander = async (commande: string) => {
    setAvis(null);
    const fait = await refTerminal.current?.commander(commande).catch(() => false);
    if (!fait) setAvis(`${commande} n'est pas parti : le terminal attend autre chose, ou ta ligne n'est pas vide.`);
  };

  const courant = ONGLETS.find((o) => o.id === onglet)!;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="rk-fiche-tete">
        <div className="rk-fiche-ligne v2-tete-ligne">
          <AgentAvatar slug={agent.nom} taille={40} etat={cadreAvatar(agent.etat)} />
          <div className="min-w-0 flex-1">
            <h2 className="rk-fiche-nom v2-nom">{agent.nom}</h2>
            <div className="rk-fiche-desc v2-type">
              {agent.type === "equipier" && agent.parent ? `Équipier de ${agent.parent}` : LIBELLE_TYPE[agent.type]}
            </div>
          </div>
          <PuceEtat etat={agent.etat} />
        </div>
        <div className="rk-fiche-actions v2-gestes">
          <button type="button" data-action="basculer" disabled={geste} onClick={() => void basculer()} className="rk-btn-2">
            {arrete ? "Rallumer" : "Éteindre"}
          </button>
          {agent.type !== "equipier" && (
            <button
              type="button"
              aria-expanded={voirEquipiers}
              onClick={() => setVoirEquipiers((v) => !v)}
              className="rk-btn-2"
            >
              Équipiers · {equipiers.length}
            </button>
          )}
          <button type="button" data-fermer onClick={onFermer} className="rk-btn-2">
            Fermer
          </button>
        </div>
        {voirEquipiers && <Equipiers equipiers={equipiers} onOuvrir={onOuvrir} />}
      </header>

      <dl className="v2-bande">
        <div>
          <dt className="v2-etiquette">Projet</dt>
          <dd>{agent.projet ?? <span className="v2-rien">Sans projet</span>}</dd>
        </div>
        <div>
          <dt className="v2-etiquette">En cours</dt>
          <dd />
        </div>
        <div>
          <dt className="v2-etiquette">Ensuite</dt>
          <dd />
        </div>
      </dl>

      <div role="tablist" aria-label={`Fiche de ${agent.nom}`} className="v2-onglets">
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={o.id === onglet}
            onClick={() => setOnglet(o.id)}
          >
            {o.libelle}
          </button>
        ))}
      </div>

      {onglet === "terminal" ? (
        <>
          <Terminal ref={refTerminal} nom={agent.nom} client={service.client} liaison={service.liaison} />
          {avis && (
            <p role="status" className="v2-avis">
              {avis}
              <button type="button" onClick={() => setAvis(null)} className="v2-lien">
                fermer
              </button>
            </p>
          )}
        </>
      ) : (
        <div role="tabpanel" className="v2-bientot">
          {courant.bientot}
        </div>
      )}

      <Pied
        jauge={agent.jauge}
        actif={onglet === "terminal" && !arrete && service.liaison === "branche"}
        onCommande={(c) => void commander(c)}
      />
    </div>
  );
}

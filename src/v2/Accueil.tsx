// L'accueil : l'heure, et les agents allumés, celui qui t'attend en premier.

import type { CSSProperties } from "react";
import { AgentAvatar } from "@/components/roster/AgentAvatar";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { etatCiel, variablesCiel } from "@/lib/ciel.mjs";
import { formatDateLongue, libelleFuseau } from "@/lib/tableau-de-bord.mjs";
import { LIBELLE_TYPE, estAllume, lignesAccueil } from "./agents";
import { duree } from "./duree";
import { PuceEtat, cadreAvatar } from "./PuceEtat";
import type { FicheAgent } from "./types";

function Ciel({ hh, mm, t }: { hh: string; mm: string; t: number }) {
  const visible = useFenetreVisible();
  const etat = etatCiel(new Date(t).getHours());
  return (
    <section
      aria-label="Horloge"
      data-ciel={etat}
      data-cache={visible ? undefined : ""}
      className="rk-ciel"
      style={variablesCiel(etat) as CSSProperties}
    >
      <div aria-hidden className="rk-ciel-couche rk-ciel-etoiles" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-2" />
      <div aria-hidden className="rk-ciel-couche rk-ciel-nuages-1" />
      <div className="rk-ciel-rangee v2-ciel-rangee">
        <div className="rk-ciel-horloge">
          <div className="rk-ciel-heure rk-ombre-texte-dure">
            {hh}
            <span className="rk-ciel-deux-points">:</span>
            {mm}
          </div>
          <div className="rk-ciel-puce rk-ciel-date">{formatDateLongue(t)}</div>
          <div className="rk-ciel-puce rk-ciel-fuseau">{libelleFuseau(t)}</div>
        </div>
      </div>
    </section>
  );
}

function Ligne({ agent, t, onOuvrir }: { agent: FicheAgent; t: number; onOuvrir: () => void }) {
  const attend = agent.etat === "t-attend";
  return (
    <li data-agent={agent.nom} data-etat={agent.etat} className="rk-flotte-ligne v2-ligne">
      <button type="button" onClick={onOuvrir} className="rk-flotte-id rk-flotte-ouvrir">
        <AgentAvatar slug={agent.nom} taille={40} etat={cadreAvatar(agent.etat)} />
        <span className="min-w-0">
          <span className="rk-flotte-nom block uppercase">{agent.nom}</span>
          <span className="rk-flotte-role">
            <span className="v2-role-type">
              {agent.type === "equipier" && agent.parent
                ? `Équipier de ${agent.parent}`
                : LIBELLE_TYPE[agent.type]}
            </span>
            <span className="v2-role-projet">{agent.projet ?? "Sans projet"}</span>
          </span>
        </span>
      </button>
      <span className="v2-ligne-projet">
        {agent.projet ?? <span className="v2-rien">Sans projet</span>}
      </span>
      <span className="v2-ligne-etat">
        <PuceEtat etat={agent.etat} />
        {attend && agent.question && (
          <span className="v2-ligne-question" title={agent.question}>
            {agent.question}
          </span>
        )}
      </span>
      <span className="v2-ligne-duree">{duree(agent.depuis, t)}</span>
    </li>
  );
}

export function Accueil({
  agents,
  ouverture,
  onOuvrir,
  onNouveau,
}: {
  agents: FicheAgent[];
  ouverture: boolean;
  onOuvrir: (nom: string) => void;
  onNouveau: () => void;
}) {
  const { hh, mm, t } = useHeureMinute();
  const lignes = lignesAccueil(agents);
  const allumes = agents.filter(estAllume).length;
  return (
    <main data-surface="accueil" className="v2-accueil flex min-w-0 flex-1 flex-col overflow-hidden">
      <Ciel hh={hh} mm={mm} t={t} />
      <div className="rk-reglette v2-reglette">
        <span className="rk-reglette-etiquette rk-libelle-fort">Agents allumés · {allumes}</span>
        <button
          type="button"
          data-action="ouvrir-agent"
          disabled={ouverture}
          onClick={onNouveau}
          className="v2-ouvrir"
        >
          {ouverture ? "Ouverture…" : "+ Ouvrir un agent"}
        </button>
      </div>
      {lignes.length === 0 ? (
        <p className="v2-vide">Aucun agent allumé.</p>
      ) : (
        <ul className="rk-flotte-lignes v2-lignes">
          {lignes.map((a) => (
            <Ligne key={a.nom} agent={a} t={t} onOuvrir={() => onOuvrir(a.nom)} />
          ))}
        </ul>
      )}
    </main>
  );
}

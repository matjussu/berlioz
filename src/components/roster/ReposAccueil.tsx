// L'ACCUEIL AU REPOS - refonte V7, lot 1b.
//
// La bande qui parle quand rien n'attend : ni accord, ni arbitrage, ni ordre
// bloque ou en cours. Trois colonnes de MESURE, bornees et bornes ecrites :
// ce qui a ete livre pendant qu'on ne regardait pas, ce qui va tourner, quel
// agent s'est tu. Aucune phrase, aucun orange : ce sont des valeurs passives,
// pas des appels a agir.
//
// CETTE ZONE A DEJA VECU ET ELLE A ETE RETIREE : posee par db5c725 (31/07),
// retiree par b50680d (04/09, allegement de l'Accueil, decision Matteo),
// rappelee par la spec V7 du 10/09 et rendue COMPACTE par l'arbitrage Jarvis
// du 11/09 (option A). Ce qui se dit vit dans lib/repos.mjs, pur et teste ; ce
// composant le lit et le met en forme.

import { useEffect, useState, type ReactNode } from "react";
import type { ActiviteView, AgentStatus, OrderView } from "@/lib/agentHost";
import { agentHost } from "@/lib/agentHost";
import { FENETRES, MAX_LIGNES, lectureRepos } from "@/lib/repos.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatClock, formatRelative } from "@/lib/format";
import { useHeureMinute } from "./Horloge";
import { NonMesure } from "./NonMesure";

const SABOTE = uiSabotaged("repos-non-mesure-silencieux");

/** Les champs lus de `automation.list` et `ritual.list` (formes des panneaux
 *  AutomationsPanel.tsx et RitualsPanel.tsx). */
type Automation = { slug: string; mission: string; actif: boolean; prochaine: string | null };
type Rituel = { slug: string; libelle: string; at: string | null; actif: boolean };

function Colonne({
  id,
  titre,
  borne,
  n,
  children,
}: {
  id: string;
  titre: string;
  borne: string;
  n: number;
  children: ReactNode;
}) {
  return (
    <div data-colonne={id} className="rk-repos-colonne">
      <div className="rk-repos-tete">
        <span className="rk-libelle">{titre}</span>
        <span className="rk-libelle-fin">{borne}</span>
      </div>
      {children}
      {n > MAX_LIGNES && (
        <span className="rk-libelle-fin">
          + {n - MAX_LIGNES} autre{n - MAX_LIGNES > 1 ? "s" : ""}
        </span>
      )}
    </div>
  );
}

/** "aucun" : un vide MESURE, qui se dit. "je ne sais pas" a son propre rendu. */
const Aucun = () => <span className="rk-libelle-fin">aucun</span>;

export function ReposAccueil({
  ordres,
  order,
  agents,
  activite,
  onOuvrirOrdre,
  onOuvrirAgent,
}: {
  ordres: OrderView[];
  order: string[];
  agents: Record<string, AgentStatus>;
  activite: Record<string, ActiviteView>;
  onOuvrirOrdre: (o: OrderView) => void;
  onOuvrirAgent: (slug: string) => void;
}) {
  // L'heure de la barre et du ciel, epinglable sous harnais.
  const { t } = useHeureMinute();

  // Rituels et automatisations ne sont pas dans l'etat de la fenetre : on les
  // lit ici. `null` = pas lu, ou illisible : la colonne le DIT (non mesure) au
  // lieu d'afficher un vide qu'on lirait comme "rien de prevu".
  const [automations, setAutomations] = useState<Automation[] | null>(null);
  const [rituels, setRituels] = useState<Rituel[] | null>(null);
  const [lecture, setLecture] = useState(0);
  useEffect(() => {
    let vivant = true;
    agentHost
      .request<Automation[]>("automation.list")
      .then((a) => vivant && setAutomations(a ?? []))
      .catch(() => vivant && setAutomations(null));
    agentHost
      .request<Rituel[]>("ritual.list")
      .then((r) => vivant && setRituels(r ?? []))
      .catch(() => vivant && setRituels(null));
    return () => {
      vivant = false;
    };
  }, [lecture]);

  const rituelsMesures = automations !== null && rituels !== null;
  const l = lectureRepos({
    ordres,
    automations: automations ?? [],
    rituels: rituels ?? [],
    order,
    activite,
    t,
    sabote: SABOTE,
  });

  // RELECTURE SUR UN FAIT, PAS EN SONDAGE : quand l'heure depasse la prochaine
  // execution d'une automatisation, le moteur en a calcule une autre.
  const echeance = l.rituels.find((x) => x.genre === "automation")?.a ?? null;
  useEffect(() => {
    if (echeance !== null && t >= echeance) setLecture((n) => n + 1);
  }, [t, echeance]);

  if (!l.affiche) return null;
  const nom = (slug: string) => agents[slug]?.name ?? slug;
  return (
    <section data-surface="accueil-repos" aria-label="Au repos" className="rk-repos">
      <Colonne id="livre" titre="Livré" borne={`${FENETRES.livraisonH} dernières heures`} n={l.livres.length}>
        {l.livres.length === 0 ? (
          <Aucun />
        ) : (
          l.livres.slice(0, MAX_LIGNES).map((o) => (
            <button key={o.order_id} type="button" onClick={() => onOuvrirOrdre(o)} className="rk-repos-ligne">
              <span className="rk-repos-titre">{o.title}</span>
              <span className="rk-repos-quand">{formatRelative(o.done_at)}</span>
            </button>
          ))
        )}
      </Colonne>

      <Colonne id="rituels" titre="Prochains rituels" borne={`${FENETRES.rituelsH} prochaines heures`} n={l.rituels.length}>
        {!rituelsMesures ? (
          <NonMesure quoi="Rituels et automatisations" />
        ) : l.rituels.length === 0 ? (
          <Aucun />
        ) : (
          l.rituels.slice(0, MAX_LIGNES).map((x) => (
            <div key={`${x.genre}-${x.slug}`} data-rituel={x.genre} className="rk-repos-ligne">
              <span className="rk-repos-titre">{x.libelle}</span>
              <span className="rk-repos-quand">{x.heure ?? formatClock(new Date(x.a).toISOString())}</span>
            </div>
          ))
        )}
      </Colonne>

      <Colonne id="silencieux" titre="Silencieux" borne={`depuis plus de ${FENETRES.silenceH} h`} n={l.silencieux.length}>
        {l.silencieux.length === 0 && l.nonMesures.length === 0 && <Aucun />}
        {l.silencieux.slice(0, MAX_LIGNES).map((x) => (
          <button
            key={x.slug}
            type="button"
            data-silence="mesure"
            onClick={() => onOuvrirAgent(x.slug)}
            className="rk-repos-ligne"
          >
            <span className="rk-repos-titre">{nom(x.slug)}</span>
            <span className="rk-repos-quand">{formatRelative(x.depuis)}</span>
          </button>
        ))}
        {/* NON MESURE, dit et non tu : un agent sans journal n'est pas un agent
            silencieux, et le ranger avec eux affirmerait une mesure absente. */}
        {l.nonMesures.map((slug) => (
          <div key={slug} data-silence="non-mesure" className="rk-repos-ligne">
            <span className="rk-repos-titre rk-repos-titre--attenue">{nom(slug)}</span>
            <NonMesure quoi={`Activité de ${nom(slug)}`} />
          </div>
        ))}
      </Colonne>
    </section>
  );
}

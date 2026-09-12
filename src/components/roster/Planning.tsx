// LE PLANNING - KANBAN, PROJECTION VIVANTE DU BACKLOG (chantier 26/08).
//
// 4 COLONNES kanban (Backlog / En cours / Bloquee / Livree), chacune une LISTE
// verticale scrollable des cartes de TOUS les agents pour cet etat. L'agent n'est
// plus une ligne a hauteur fixe (qui faisait CHEVAUCHER les cartes quand un agent
// en avait beaucoup) : il devient un BADGE sur la carte, et la colonne s'allonge.
//
// La logique reste PURE et testee dans src/lib/colonnes-planning.mjs :
// deriverColonnes (derivation par agent, inchangee) puis agregerParColonne
// (aplatit par etat, chaque carte GARDE son agent). Deux natures : En cours +
// Bloquee = etat courant (max 1 carte/agent) ; Backlog + Livree = listes.
//
// Le pixel n'est PAS teste ici (temoin visuel = recette Matteo). CARTES PAR
// AGENT : une carte est liee a UN agent ; le relais (Claudette livre -> Jarvis
// valide) fait apparaitre une 2e carte en Bloquee portant le badge du RECEVEUR,
// via son snapshot - le moteur ne fabrique rien.

import type { AgentStatus, ObservedState, OrderView, Arbitrage, PlanningLine } from "@/lib/agentHost";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";
import { lecturePlan } from "@/lib/plan-agent.mjs";
import { libelleProjet } from "@/lib/non-classe.mjs";
import { deriverColonnes, agregerParColonne } from "@/lib/colonnes-planning.mjs";
import { useState } from "react";
import { uiSabotaged } from "@/lib/uiSabotage";

/** Le badge AGENT porte par chaque carte (icone + nom), a la place de l'en-tete
 *  de ligne du layout precedent. */
function AgentBadge({ slug, name }: { slug: string; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-agent={slug}>
      <AgentAvatar slug={slug} taille={16} etat="actif" />
      <span className="min-w-0 truncate text-[10px] font-bold tracking-[0.05em] text-rk-dim uppercase">
        {name}
      </span>
    </span>
  );
}

function ColonneVide() {
  return <p className="rk-libelle-fin px-1 py-2">Aucune carte</p>;
}

/** Le TON d'une colonne (maquette : .col, .col--live, .col--block).
 *  "alerte" est un APLAT ORANGE sur l'en-tete entier : c'est le seul endroit du
 *  tableau ou la couleur porte un etat, et Bloquee est le seul etat qui appelle
 *  une action. */
type TonColonne = "neutre" | "vif" | "alerte";

function Colonne({
  libelle,
  count,
  children,
  derniere,
  ton = "neutre",
}: {
  libelle: string;
  count: number;
  children: React.ReactNode;
  derniere?: boolean;
  ton?: TonColonne;
}) {
  // L'APLAT ORANGE SE RETIRE AVEC SON ETAT (lot 3c, defaut introduit au 3a).
  //
  // Cet aplat DIT "quelque chose attend une decision" - c'est le seul endroit du
  // tableau ou la couleur porte un etat. A zero carte, il affirmait donc une
  // alerte pour rien : l'interface mentait, et c'est le premier invariant.
  // Le defaut etait d'autant plus net que le COMPTEUR, lui, se retirait deja a
  // zero : l'en-tete etait a moitie honnete, le chiffre se taisait et la
  // couleur d'alarme non.
  //
  // CE QUI RESTE quand l'aplat s'en va : le filet, le libelle, la colonne. Elle
  // existe toujours et se nomme ; c'est son ALARME qui n'a plus d'objet, pas
  // elle. Aucun vecteur ne pouvait voir ce defaut (ni la derivation, ni les
  // surfaces, ni un test pur) : il fallait regarder l'image.
  //
  // Levier regle 9 : sous `bloquee-alerte-a-vide`, l'aplat revient a zero carte,
  // c'est-a-dire exactement l'etat d'avant ce lot, et le vecteur doit rougir.
  const alerte = ton === "alerte" && (count > 0 || uiSabotaged("bloquee-alerte-a-vide"));
  return (
    <div className={["flex min-w-0 flex-1 flex-col", derniere ? "" : "border-r border-rk-line"].join(" ")}>
      <div
        data-tete-colonne={libelle}
        data-alerte={alerte ? "oui" : "non"}
        className={[
          "flex flex-none items-baseline justify-between border-b border-rk-line px-3 py-2.5",
          alerte ? "bg-rk-accent" : "bg-rk-panel",
        ].join(" ")}
      >
        <span className={["rk-libelle-fort", alerte ? "text-rk-accent-fg" : ""].join(" ")}>{libelle}</span>
        {/* LE COMPTEUR NE S'AFFICHE PAS A ZERO : la colonne vide le dit deja en
            toutes lettres, et un cadre vide serait un signe sans contenu.
            L'ORANGE N'EST JAMAIS DU TEXTE SUR PAPIER ICI : sur l'aplat, le
            chiffre est en --rk-accent-txt (#BE3B06, 4,64:1) et non en orange
            vif (2,85:1, sous le seuil). La maquette pose du papier sur orange
            pour le compteur ; l'app a tranche l'inverse au lot 0b, et cette
            mesure vaut aussi ici. */}
        {count > 0 && (
          <span
            className={[
              "flex-none border px-1.5 text-[11px] leading-[1.5] font-bold tabular-nums",
              alerte
                ? "border-rk-panel bg-rk-panel text-rk-accent-txt"
                : ton === "vif"
                  ? "border-rk-act bg-rk-act text-rk-act-fg"
                  : "border-rk-line text-rk-bright",
            ].join(" ")}
          >
            {count}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        <div className="flex flex-col gap-2">{children}</div>
      </div>
    </div>
  );
}

/** Carte de backlog : badge agent + titre pousse par l'agent (rien invente). */
function CarteBacklog({ slug, name, titre }: { slug: string; name: string; titre: string }) {
  return (
    // PAS DE LIGNE PROJET ICI, et ce n'est pas un oubli : un chantier pousse par
    // un agent vaut {ref, titre} et RIEN d'autre (schema minimal, projection-
    // planning.mjs). La maquette dessine un projet sur ses cartes de backlog ;
    // cette donnee n'a aucune source, on ne l'invente pas.
    <div className="rk-carte flex flex-col gap-1.5 px-3 py-2.5">
      <span className="line-clamp-3 text-[12.5px] leading-[1.45] text-rk-bright">{titre}</span>
      <AgentBadge slug={slug} name={name} />
    </div>
  );
}

/** Carte d'ordre (En cours acked, Bloquee blocked, Livree). Le badge sur-main
 *  n'apparait que sur une carte livree qui le porte (Lot C). */
function CarteOrdre({
  slug,
  name,
  o,
  badge_sur_main,
  accent,
  vif,
  grise,
  onOuvrir,
  onArchiver,
}: {
  slug: string;
  name: string;
  o: OrderView;
  badge_sur_main?: boolean;
  /** Bloquee : filet ET ombre en orange (maquette .card--block). */
  accent?: boolean;
  /** En cours : ombre dure d'encre (maquette .card--live). */
  vif?: boolean;
  /** Carte archivee (done ET clos) : grisee, sans action archiver. */
  grise?: boolean;
  onOuvrir: () => void;
  /** Present SEULEMENT sur les cartes Livree live -> "archiver" = clore. */
  onArchiver?: () => void;
}) {
  const carte = (
    <button
      type="button"
      onClick={onOuvrir}
      className={[
        // LA CARTE EST LE COMPOSANT MAISON : `.rk-carte` porte la feuille et le
        // filet plein. L'ombre passe par `.rk-ombre-dure`, seule classe qui leve
        // le `box-shadow: none !important` de @layer base - une ombre ecrite en
        // utilitaire ici ne se rendrait tout simplement pas.
        "rk-carte flex w-full flex-col gap-1.5 px-3 py-2.5 text-left transition-colors duration-100 hover:bg-rk-sel",
        accent ? "border-rk-accent rk-ombre-dure--accent" : "",
        vif ? "rk-ombre-dure" : "",
        grise ? "opacity-55" : "",
      ].join(" ")}
    >
      {/* LA LIGNE PROJET de la maquette (.card-proj). `libelleProjet` rend la
          valeur RESERVEE invisible : un ordre sans projet le dit en francais,
          il ne montre jamais `__non-classe__` a l'ecran. */}
      <span className="rk-libelle-fin truncate">
        {libelleProjet(o.project) ?? "non rattaché"}
      </span>
      <span className="line-clamp-2 text-[12.5px] leading-[1.45] font-semibold text-rk-bright">
        {o.title}
      </span>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <AgentBadge slug={slug} name={name} />
        <span className="rk-libelle-fin truncate">{o.order_id}</span>
        {badge_sur_main !== undefined && (
          // BADGE, pas gate (Lot C) : l'entree en Livree est deja acquise
          // (order-done). Le badge DIT si le livrable est reellement sur main.
          <span
            data-badge-sur-main={badge_sur_main}
            className={["rk-libelle-fin flex-none", badge_sur_main ? "text-rk-accent-txt" : "text-rk-dim"].join(" ")}
          >
            {badge_sur_main ? "sur main" : "pas encore sur main"}
          </span>
        )}
      </div>
    </button>
  );
  // Sans action archiver (autres colonnes, cartes archivees grisees) : la carte seule.
  if (!onArchiver) return carte;
  // ARCHIVER = clore (archivage MANUEL 04/09), reversible via Rouvrir dans la
  // fiche. Bouton FRERE du <button> onOuvrir - JAMAIS imbrique (HTML invalide) -
  // avec stopPropagation pour ne pas declencher l'ouverture de la fiche.
  return (
    <div className="group relative">
      {carte}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onArchiver();
        }}
        title="Archiver (marquer clos). Reversible : Rouvrir depuis la fiche."
        aria-label="Archiver cette carte"
        className="rk-libelle-fin absolute top-1.5 right-1.5 border border-rk-line bg-rk-panel px-1.5 py-0.5 text-rk-dim opacity-0 transition-opacity duration-100 hover:text-rk-bright group-hover:opacity-100 focus-visible:opacity-100"
      >
        archiver
      </button>
    </div>
  );
}

/** En cours : le plan vivant prime (source "plan") ; sinon la carte de l'ordre
 *  acked. `illisible` passe par NonMesure (texture, pas un vide). */
function CarteEnCours({
  slug,
  name,
  source,
  ordre,
  statut,
  plan,
  onOuvrir,
  onArchiver,
}: {
  slug: string;
  name: string;
  source: "plan" | "ordre";
  ordre: OrderView | null;
  statut?: string;
  plan?: ObservedState["plan"];
  onOuvrir: (o: OrderView) => void;
  /** "archiver" une carte En cours = la clore (orphelin : order-ack sans
   *  order-done jamais). Reversible via Rouvrir. Absent sur le plan vivant
   *  (source "plan", ordre=null) : un plan vivant n'est pas un ordre a clore. */
  onArchiver: (order_id: string) => void;
}) {
  if (source === "ordre" && ordre) {
    return (
      <CarteOrdre
        slug={slug}
        name={name}
        o={ordre}
        vif
        onOuvrir={() => onOuvrir(ordre)}
        onArchiver={() => onArchiver(ordre.order_id)}
      />
    );
  }
  const l = lecturePlan(statut, plan);
  return (
    <div className="rk-carte rk-ombre-dure flex flex-col gap-1.5 px-3 py-2.5" data-plan={l.genre}>
      <AgentBadge slug={slug} name={name} />
      {l.genre === "illisible" ? (
        <span className="flex items-center gap-1.5">
          <NonMesure quoi="Plan" className="size-[9px] flex-none" />
          <span className="rk-libelle-fin">{l.phrase}</span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] tabular-nums text-rk-bright">{l.phrase}</span>
          {l.plan?.en_cours && (
            <span className="min-w-0 truncate text-[11px] text-rk-dim">{l.plan.en_cours}</span>
          )}
        </span>
      )}
    </div>
  );
}

/** Bloquee : la carte DIT qui elle attend - Matteo (arbitrage) ou Jarvis (ordre
 *  bloque). Matteo doit voir d'un coup d'oeil si ca l'attend LUI. */
function CarteBloquee({
  slug,
  name,
  attend,
  nbArbitrages,
  ordre,
  onOuvrir,
  onArchiver,
}: {
  slug: string;
  name: string;
  attend: "matteo" | "jarvis";
  nbArbitrages: number;
  ordre: OrderView | null;
  onOuvrir: (o: OrderView) => void;
  /** "archiver" une carte Bloquee (ordre blocked) = la clore. Reversible via
   *  Rouvrir. Absent sur la carte d'arbitrage (attend Matteo, ordre=null) : un
   *  arbitrage se leve, il ne se clot pas comme un ordre. */
  onArchiver: (order_id: string) => void;
}) {
  const qui = attend === "matteo" ? "attend Matteo" : "attend Jarvis";
  if (ordre) {
    return (
      <div className="flex flex-col gap-1">
        <CarteOrdre
          slug={slug}
          name={name}
          o={ordre}
          accent
          onOuvrir={() => onOuvrir(ordre)}
          onArchiver={() => onArchiver(ordre.order_id)}
        />
        <span className="px-1 rk-libelle-fin text-rk-accent-txt" data-attend={attend}>
          {qui}
        </span>
        {ordre.blocked?.reason && (
          <span className="px-1 text-[11.5px] leading-[1.5] text-rk-dim">{ordre.blocked.reason}</span>
        )}
      </div>
    );
  }
  return (
    <div className="rk-carte rk-ombre-dure--accent flex flex-col gap-1.5 border-rk-accent px-3 py-2.5">
      <AgentBadge slug={slug} name={name} />
      <span className="text-[12.5px] text-rk-bright">
        {nbArbitrages} arbitrage{nbArbitrages > 1 ? "s" : ""} en attente
      </span>
      <span className="rk-libelle-fin text-rk-accent-txt" data-attend={attend}>
        {qui}
      </span>
    </div>
  );
}

export function Planning({
  order,
  agents,
  observed,
  ordres,
  arbitrages,
  planning,
  onOuvrirOrdre,
  onArchiver,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  /** Etat observe par agent. Porte le plan vivant, qui n'a AUCUNE persistance. */
  observed: Record<string, ObservedState>;
  ordres: OrderView[];
  /** Tous les arbitrages. `null` = non mesure, jamais « aucun ». */
  arbitrages: Arbitrage[] | null;
  /** Projection vivante par agent (planning.projection). */
  planning: PlanningLine[];
  onOuvrirOrdre: (o: OrderView) => void;
  /** "archiver" une carte Livree = la clore (reversible via Rouvrir). */
  onArchiver: (order_id: string) => void;
}) {
  const [voirArchivees, setVoirArchivees] = useState(false);
  const derive = deriverColonnes(
    { agents: order, planning, ordres, observed, arbitrages },
    {
      livreeIgnoreDone: uiSabotaged("livree-ignore-done"),
      badgeToujours: uiSabotaged("badge-sur-main-toujours"),
      carteSansAgentPasse: uiSabotaged("carte-sans-agent-passe"),
      enCoursIgnoreClos: uiSabotaged("en-cours-ignore-clos"),
    },
  );
  const { backlog, encours, bloquee, livree, livreeArchivees } = agregerParColonne(derive);
  const nom = (slug: string) => agents[slug]?.name ?? slug;

  return (
    <main data-surface="planning" className="flex min-w-0 flex-1 overflow-hidden">
      <Colonne libelle="Backlog" count={backlog.length}>
        {backlog.map((c) => (
          <CarteBacklog key={`${c.agent}:${c.ref}`} slug={c.agent} name={nom(c.agent)} titre={c.titre} />
        ))}
        {backlog.length === 0 && <ColonneVide />}
      </Colonne>

      <Colonne libelle="En cours" count={encours.length} ton="vif">
        {encours.map((c) => (
          <CarteEnCours
            key={c.agent}
            slug={c.agent}
            name={nom(c.agent)}
            source={c.source}
            ordre={c.ordre}
            statut={agents[c.agent]?.status}
            plan={observed[c.agent]?.plan}
            onOuvrir={onOuvrirOrdre}
            onArchiver={onArchiver}
          />
        ))}
        {encours.length === 0 && <ColonneVide />}
      </Colonne>

      <Colonne libelle="Bloquée" count={bloquee.length} ton="alerte">
        {bloquee.map((c) => (
          <CarteBloquee
            key={c.agent}
            slug={c.agent}
            name={nom(c.agent)}
            attend={c.attend}
            nbArbitrages={c.nbArbitrages}
            ordre={c.ordre}
            onOuvrir={onOuvrirOrdre}
            onArchiver={onArchiver}
          />
        ))}
        {bloquee.length === 0 && <ColonneVide />}
      </Colonne>

      <Colonne libelle="Livrée" count={livree.length} derniere>
        {livree.map((c) => (
          <CarteOrdre
            key={`${c.agent}:${c.ordre.order_id}`}
            slug={c.agent}
            name={nom(c.agent)}
            o={c.ordre}
            badge_sur_main={c.badge_sur_main}
            onOuvrir={() => onOuvrirOrdre(c.ordre)}
            onArchiver={() => onArchiver(c.ordre.order_id)}
          />
        ))}
        {livree.length === 0 && livreeArchivees.length === 0 && <ColonneVide />}
        {livreeArchivees.length > 0 && (
          <>
            {/* Acces aux archivees = TOUTES les closes (done + en-cours + bloquee,
                elargi le 04/09), l'unique bac. Reversible : ouvrir la fiche ->
                "Rouvrir" -> la carte revient dans SA colonne d'origine (qui honore
                clos). Discret : lien + compteur. */}
            <button
              type="button"
              onClick={() => setVoirArchivees((v) => !v)}
              className="rk-libelle-fin mt-1 w-full border border-rk-line px-2 py-1 text-left text-rk-dim transition-colors hover:text-rk-bright"
            >
              {voirArchivees ? "masquer" : "afficher"} les archivées ({livreeArchivees.length})
            </button>
            {voirArchivees &&
              livreeArchivees.map((c) => (
                <CarteOrdre
                  key={`arch:${c.agent}:${c.ordre.order_id}`}
                  slug={c.agent}
                  name={nom(c.agent)}
                  o={c.ordre}
                  badge_sur_main={c.badge_sur_main}
                  grise
                  onOuvrir={() => onOuvrirOrdre(c.ordre)}
                />
              ))}
          </>
        )}
      </Colonne>
    </main>
  );
}

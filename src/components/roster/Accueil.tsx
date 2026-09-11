// ACCUEIL DECISIONNEL - la porte de l'application.
//
// L'application s'ouvrait sur une conversation. Elle s'ouvre maintenant sur ce
// qui attend une decision, ce qui est le produit en une phrase : il repond en
// silence a deux questions, et il y repond en permanence. Qu'est-ce qui attend
// ma decision. Ou en sont mes agents.
//
// TROIS ETATS, tous dessines dans les planches sauf le troisieme, dont les
// planches ne montrent que le vide.
//
// ------------------------------------------------------------------------
// L'ETAT VIDE, ET POURQUOI IL MONTRE CA
//
// C'est l'etat le plus frequent de la journee, et c'etait le plus pauvre : la
// moitie haute etait vide. Le remplir de graphiques recapitulatifs aurait ete
// facile et malhonnete - il aurait fallu inventer des chiffres, et sur l'ecran
// qu'on regarde en confiance, le matin, sans se mefier.
//
// Il montre donc une CASCADE de ce qui est mesure, dans l'ordre des questions
// que l'ordre pose : rien n'attend ma decision, alors qu'est-ce qui est bloque
// et depuis combien de temps ; rien n'est bloque, alors a quoi va servir ma
// journee ; rien n'est en cours non plus, alors on le dit et on s'arrete.
//
// Le premier niveau est le plus utile et c'est celui qu'on ne voit nulle part
// ailleurs : un ordre BLOQUE n'attend pas de decision - c'est justement le
// probleme. Il attend qu'on remarque qu'il est bloque. La file vide est
// exactement le moment ou on a le temps de le remarquer.

import type { AgentStatus, ApprovalEntry, ObservedState, ActiviteView, OrderView, Arbitrage } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { BandeauxAccord } from "./BandeauAccord";
import { ReposAccueil } from "./ReposAccueil";
// LE CONTRAT PARTAGE AVEC LE TELEPHONE. Fichier physique unique : la selection
// de ce qui attend, la phrase du vide et le libelle d'un rattachement absent
// sont les MEMES des deux cotes. Les redire ici rouvrirait la divergence que
// `etat-ordre.mjs` a fermee apres douze heures de comptes contradictoires.
import { compteEnAttente, lectureArbitrages, libelleRattachement } from "@/lib/arbitrage.mjs";
import { fileDApprobation } from "@/lib/accueil-file.mjs";
import { statutAffiche } from "@/lib/etat-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatRelative, formatTokens } from "@/lib/format";
import { verbeDecision } from "@/lib/verbeDecision";
import { useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import { BandeActivite } from "./BandeActivite";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";
import { TableauDeBord } from "./TableauDeBord";

const RISQUE: Record<string, string> = {
  high: "Action sensible",
  medium: "Action à confirmer",
  low: "Action courante",
};

// ---------------------------------------------------------------------------
// La decision de tete, depliee
// ---------------------------------------------------------------------------

function DecisionDepliee({
  demande,
  agent,
  avalBloque,
  onDecide,
}: {
  demande: ApprovalEntry;
  agent: AgentStatus | undefined;
  /** Ordres a l'arret derriere cette decision. `null` = non mesure. */
  avalBloque: number | null;
  onDecide: (id: string, d: "approved" | "denied") => void;
}) {
  const v = verbeDecision(demande.action_kind);
  const risque = RISQUE[demande.risk] ?? RISQUE.medium;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* En-tete : qui, quoi, depuis quand. L'anciennete est en VERMILLON
          parce qu'elle est la mesure du cout de mon inaction - c'est la seule
          chose de cet en-tete sur laquelle j'agis en decidant. */}
      <div className="flex flex-none items-start gap-5 border-b border-rk-line px-7 py-5">
        <AgentAvatar slug={demande.agent} taille={56} etat="attente" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] leading-[1.4] font-semibold text-rk-bright">
            <span className="font-bold">{agent?.name ?? demande.agent}</span> {demande.title}
          </h2>
          <div className="mt-2 flex items-center gap-3">
            <span className="rk-libelle">{risque}</span>
            {v.nature && <span className="rk-libelle">{v.nature}</span>}
          </div>
        </div>
        <div className="flex-none text-right">
          <div className="text-[30px] leading-none font-bold tracking-[-0.04em] text-rk-accent tabular-nums">
            {formatRelative(demande.created_at).replace(/^il\s*y\s*a\s*/u, "")}
          </div>
          <div className="rk-libelle-fin mt-1.5">
            {avalBloque == null ? (
              <NonMesure quoi="Ordres à l'arrêt derrière" />
            ) : avalBloque > 0 ? (
              `${avalBloque} ordre${avalBloque > 1 ? "s" : ""} à l'arrêt derrière`
            ) : (
              "rien à l'arrêt derrière"
            )}
          </div>
        </div>
      </div>

      {/* La commande EXACTE, telle que le hub l'a enregistree. Jamais une
          reformulation : c'est ce qui sera lance. */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 px-7 py-5">
        {demande.command && (
          <div className="border border-rk-line bg-rk-field px-4 py-3 text-[13px] leading-[1.7] break-all text-rk-strong">
            {demande.command}
          </div>
        )}
        {demande.cwd && <div className="text-[11.5px] text-rk-dim">dans {demande.cwd}</div>}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "approved")}
            className="rk-btn"
          >
            {v.faire}
          </button>
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "denied")}
            className="rk-btn-2"
          >
            Refuser
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// La file, en colonne
// ---------------------------------------------------------------------------

function LigneFile({
  demande,
  agent,
  rang,
  actif,
  onOuvrir,
}: {
  demande: ApprovalEntry;
  agent: AgentStatus | undefined;
  rang: number;
  actif: boolean;
  onOuvrir: () => void;
}) {
  const v = verbeDecision(demande.action_kind);
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className={[
        "grid w-full grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-rk-line px-4 py-3 text-left transition-colors duration-100",
        actif ? "bg-rk-accent text-rk-accent-fg" : "hover:bg-rk-sel",
      ].join(" ")}
    >
      <span className="text-[11px] tabular-nums">{String(rang).padStart(2, "0")}</span>
      <span className="truncate text-[11px] tracking-[0.06em] uppercase">
        {agent?.name ?? demande.agent}
        {v.nature ? ` · ${v.nature}` : ""}
      </span>
      <span className="text-[12px] tabular-nums">
        {formatRelative(demande.created_at).replace(/^il\s*y\s*a\s*/u, "")}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// L'etat vide : la cascade
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// LES ARBITRAGES - la bande qui n'a pas le droit d'avoir de trous
// ---------------------------------------------------------------------------
//
// ELLE EST A PART DE LA FILE D'APPROBATION, et ce n'est pas une question de
// mise en page. Une approbation AUTORISE une action que l'agent a deja decidee ;
// un arbitrage TRANCHE une question qu'il ne peut pas decider. Les fondre dans
// une liste ferait porter deux sens aux memes boutons - le code les separe
// partout ailleurs pour cette raison, l'ecran ne va pas les recoller.
//
// MASQUEE QUAND VIDE (decision Matteo 04/09, allegement de l'Accueil). Avant,
// elle se voyait meme vide pour distinguer « rien n'attend » de « le bloc a ete
// retire » ; Matteo a tranche l'inverse : pas d'arbitrage en attente -> pas de
// bande. Le cas NON MESURE (arbitrages null) est masque de meme (il se resout en
// [] au fetch). Visibilite gatee au call site sur compteEnAttente > 0.
//
// AUCUN FILTRE ICI. La selection vient du contrat partage avec le telephone
// (`src/lib/arbitrage.mjs`), pas de ce composant : le jour ou l'un des deux
// ecrans filtrerait a sa facon, un arbitrage disparaitrait de l'un et pas de
// l'autre, et personne ne le verrait.
function LigneArbitrage({
  a,
  agents,
  projets,
  onRepondre,
}: {
  a: Arbitrage;
  agents: Record<string, AgentStatus>;
  projets: { slug: string; name?: string }[];
  onRepondre: (id: string, reponse: string, projet: string | null) => Promise<string | null>;
}) {
  const [texte, setTexte] = useState("");
  const [projet, setProjet] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const envoyer = async () => {
    const propre = texte.trim();
    // UNE REPONSE VIDE N'EST PAS UNE REPONSE, et on le dit ici plutot que de
    // laisser le moteur refuser : l'aller-retour ferait croire a une panne.
    if (!propre) {
      setErreur("écrivez une réponse d'abord");
      return;
    }
    setEnvoi(true);
    setErreur(null);
    const echec = await onRepondre(a.id, propre, projet || null);
    setEnvoi(false);
    // LE VERDICT DU MOTEUR EST RENDU TEL QUEL. Repondre a un arbitrage deja
    // repondu doit se voir : quelqu'un a pu repondre depuis le telephone entre
    // le rendu de cet ecran et le clic.
    if (echec) setErreur(echec);
    else setTexte("");
  };

  return (
    // MEME FORME QUE LE BANDEAU D'ACCORD (refonte V7, lot 1b, spec §4) :
    // lisere, avatar, libelle, question en Archivo, geste a droite. Les portes
    // ne bougent pas : data-arbitrage, data-champ-reponse, data-champ-projet,
    // data-repondre, data-erreur-reponse, et les memes libelles.
    <li data-arbitrage={a.id} className="rk-accord">
      <AgentAvatar slug={a.agent} taille={40} etat="attente" />
      <div className="min-w-0">
        <span className="rk-accord-lbl">[ Arbitrage ] · {agents[a.agent]?.name ?? a.agent}</span>
        <div className="rk-accord-msg">{a.question}</div>
        <div className="rk-accord-meta">
          {formatRelative(a.cree_le)} · {libelleRattachement(a)}
          {a.bloquant ? " · bloque l'agent" : ""}
        </div>
        <p className="rk-accord-reco">Il recommande : {a.recommandation}</p>
        <div className="rk-accord-reponse">
          <input
            type="text"
            data-champ-reponse={a.id}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void envoyer();
            }}
            placeholder="Votre réponse, en une ligne"
            className="min-w-0 flex-1 border border-rk-line bg-rk-field px-3 py-1.5 text-[13px] text-rk-strong"
          />
          {/* LE PROJET S'ATTACHE ICI, et seulement s'il manque. Aucune valeur
              preselectionnee : « sans projet » est l'etat REEL de l'objet, pas
              un defaut a corriger. Preselectionner ferait de chaque reponse un
              rattachement non demande, indistinguable d'une intention. */}
          {!a.projet && projets.length > 0 && (
            <select
              data-champ-projet={a.id}
              value={projet}
              onChange={(e) => setProjet(e.target.value)}
              className="border border-rk-line bg-rk-field px-2 py-1.5 text-[12px] text-rk-strong"
            >
              <option value="">Sans projet</option>
              {projets.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name ?? p.slug}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            data-repondre={a.id}
            disabled={envoi}
            onClick={() => void envoyer()}
            className="rk-btn"
          >
            {envoi ? "Envoi…" : "Répondre"}
          </button>
        </div>
        {erreur && (
          <p data-erreur-reponse className="rk-libelle mt-1 text-rk-accent-txt">
            {erreur}
          </p>
        )}
      </div>
    </li>
  );
}

function BandeArbitrages({
  arbitrages,
  agents,
  projets,
  onRepondre,
}: {
  /** `null` = le moteur n'a pas repondu. Ce n'est PAS une liste vide. */
  arbitrages: Arbitrage[] | null;
  agents: Record<string, AgentStatus>;
  projets: { slug: string; name?: string }[];
  onRepondre: (id: string, reponse: string, projet: string | null) => Promise<string | null>;
}) {
  // Le levier du temoin : on laisse tomber a l'AFFICHAGE ce qui n'a pas de
  // projet. Les objets restent enregistres et comptes - c'est bien l'ecran qui
  // ment, et c'est ce que le vecteur doit voir.
  const source = uiSabotaged("arbitrage-accueil-muet")
    ? (arbitrages ?? []).filter((a) => a.projet)
    : arbitrages;
  const lecture = lectureArbitrages(source, arbitrages !== null);

  return (
    // Depuis le lot 1b, chaque arbitrage est un bandeau pleine largeur (meme
    // forme que l'accord) : la section ne porte plus de marge, seulement sa
    // legende et son compte.
    <section data-surface="arbitrages" data-genre={lecture.genre} className="flex-none">
      <div className="flex items-baseline gap-3 border-b border-rk-line px-7 py-2.5">
        <span className="rk-libelle-fort">Arbitrages</span>
        <span className="rk-libelle" data-compte-arbitrages={lecture.items.length}>
          {lecture.items.length}
        </span>
      </div>
      {lecture.genre === "plein" ? (
        <ul className="flex flex-col">
          {lecture.items.map((a) => (
            <LigneArbitrage
              key={a.id}
              a={a}
              agents={agents}
              projets={projets}
              onRepondre={onRepondre}
            />
          ))}
        </ul>
      ) : (
        // Le vide DIT lequel il est. « Mesuré, il est vide » et « je n'ai pas
        // su lire » ne se rendent jamais pareil : la phrase vient du contrat
        // partage, donc les deux surfaces disent la meme chose.
        <p className="rk-libelle mt-2">{lecture.phrase}</p>
      )}
    </section>
  );
}

function Vide({
  bloques,
  enCours,
  onOuvrirOrdre,
}: {
  bloques: OrderView[];
  enCours: OrderView[];
  onOuvrirOrdre: (o: OrderView) => void;
}) {
  if (bloques.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-none items-baseline gap-3 border-b border-rk-line px-7 py-4">
          <span className="rk-libelle-fort">Rien n'attend votre décision</span>
          <span className="rk-libelle">mais {bloques.length} ordre{bloques.length > 1 ? "s sont bloqués" : " est bloqué"}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {bloques.map((o) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex w-full items-start gap-4 border-b border-rk-line border-l-[3px] border-l-rk-accent px-7 py-4 text-left transition-colors hover:bg-rk-sel"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <span className="rk-libelle-fin">{o.order_id}</span>
                  <span className="text-[13px] font-semibold text-rk-bright">{o.title}</span>
                </div>
                {/* Le MOTIF est celui que l'agent a ecrit. On ne le reformule
                    pas : c'est lui qui sait pourquoi il est bloque. */}
                <div className="rk-prose mt-1.5">
                  {o.blocked?.reason ?? <NonMesure quoi="Motif du blocage" />}
                </div>
              </div>
              <div className="flex-none text-right">
                <div className="text-[13px] font-bold text-rk-accent tabular-nums">
                  {formatRelative(o.blocked?.at ?? o.dispatched_at).replace(/^il\s*y\s*a\s*/u, "")}
                </div>
                {o.aval_bloque > 0 && (
                  <div className="rk-libelle-fin mt-1">{o.aval_bloque} en aval</div>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (enCours.length) {
    // LES TROIS MESURES VIVENT AUSSI ICI, et pas seulement dans la branche
    // completement vide. C'est un defaut de conception trouve par le vecteur :
    // un ordre porteur d'une echeance et non livre est, par definition, EN
    // COURS. La colonne "echeance" ne pouvait donc jamais avoir de contenu
    // dans la branche du bas, ou l'on n'arrive que lorsque plus rien n'est en
    // cours. Elle aurait ete verte, vide, et inutile a vie.
    //
    // Le defaut a corriger est "l'espace de decision est trop grand et reste
    // vide", et cet espace est vide des que la file de decisions l'est - pas
    // seulement quand plus rien ne tourne.
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-none items-baseline gap-3 border-b border-rk-line px-7 py-4">
          <span className="rk-libelle-fort">Rien n'attend votre décision</span>
          <span className="rk-libelle">
            {enCours.length} ordre{enCours.length > 1 ? "s" : ""} en cours
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {enCours.map((o) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex w-full items-baseline gap-4 border-b border-rk-line px-7 py-3 text-left transition-colors hover:bg-rk-sel"
            >
              <span className="rk-libelle-fin w-[190px] flex-none truncate">{o.order_id}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-rk-text">{o.title}</span>
              <span className="rk-libelle-fin flex-none">{o.to}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // AU REPOS COMPLET : rien ne bloque, rien n'est en cours. La home se reduit
  // au registre des agents, rendu en permanence par le parent (allegement
  // decide par Matteo le 04/09 : la zone Repos 3-colonnes est retiree).
  return null;
}

// ---------------------------------------------------------------------------
// Le registre des agents
// ---------------------------------------------------------------------------

function Registre({
  order,
  agents,
  observed,
  activite,
  approvals,
  onOuvrirAgent,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, { approval_id: string }[]>;
  onOuvrirAgent: (slug: string) => void;
}) {
  return (
    // LE REGISTRE GARDE SA LEGENDE ET UNE LIGNE ET DEMIE (lot 1b) : c'est la
    // charniere des decisions, au-dessus, qui defile quand la fenetre est
    // courte - la flotte ne disparait pas sous elle.
    <div className="flex min-h-[150px] flex-[1.1] flex-col border-t border-rk-rule">
      <div className="grid flex-none grid-cols-[300px_1fr_150px] border-b border-rk-line px-6 py-2.5">
        <span className="rk-libelle">Agents · {order.length}</span>
        <span className="rk-libelle text-right">activité des 10 dernières minutes</span>
        <span className="rk-libelle text-right">jetons · depuis</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {order.map((slug) => {
          const a = agents[slug];
          if (!a) return null;
          const obs = observed[slug];
          const attente = (approvals[slug] ?? []).length > 0;
          const arrete = a.status === "stopped" || a.status === "error";
          // ÉTAT FIN (Lot 5) : Endormi / En file. `libelle` n'est présent que
          // pour ces états ; on l'affiche avant la description, il dit POURQUOI
          // l'agent est arrêté.
          const etat = statutAffiche(a);
          return (
            <button
              key={slug}
              type="button"
              onClick={() => onOuvrirAgent(slug)}
              // Les lignes s'ETIRENT pour occuper la hauteur, comme sur les
              // planches : trois agents ne doivent pas laisser deux tiers de
              // registre vides, et la bande d'activite gagne de la place au
              // passage - c'est elle qu'on vient lire.
              className="grid min-h-[64px] w-full flex-1 grid-cols-[300px_1fr_150px] items-center gap-4 border-b border-rk-line px-6 py-3 text-left transition-colors hover:bg-rk-sel"
            >
              <span className="flex items-center gap-3.5">
                <AgentAvatar
                  slug={slug}
                  taille={40}
                  etat={attente ? "attente" : arrete ? "arrete" : "actif"}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold tracking-[0.06em] text-rk-bright uppercase">
                    {a.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-rk-dim">
                    {attente ? (
                      <span className="text-rk-accent-txt">Attend votre accord</span>
                    ) : etat.libelle ? (
                      // Endormi / En file : distinct d'un arrêt ordinaire.
                      etat.libelle
                    ) : obs?.plan?.total != null ? (
                      <Progression plan={obs.plan} compact />
                    ) : (
                      (a.description ?? (arrete ? "Arrêté" : "Prêt"))
                    )}
                  </span>
                </span>
              </span>
              <BandeActivite activite={activite[slug]} hauteur={30} />
              <span className="text-right">
                <span className="block text-[13px] text-rk-text tabular-nums">
                  {obs?.usage ? formatTokens(obs.usage.input_tokens + obs.usage.output_tokens) : <NonMesure quoi="Jetons" />}
                </span>
                <span className="rk-libelle-fin mt-0.5 block">
                  {a.started_at ? formatRelative(a.started_at).replace(/^il\s*y\s*a\s*/u, "") : "—"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function Accueil({
  order,
  agents,
  observed,
  activite,
  approvals,
  channels,
  arbitrages,
  projets,
  onRepondre,
  ordres,
  selection,
  onSelection,
  onDecide,
  onOuvrirAgent,
  onOuvrirOrdre,
  onVoirPlanning,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, ApprovalEntry[]>;
  /** Les canaux : le bandeau d'accord dit si le telephone a recu la demande. */
  channels: Record<string, ChannelView>;
  /** Tous les arbitrages, sans filtre. `null` = non mesure, jamais "aucun". */
  arbitrages: Arbitrage[] | null;
  projets: { slug: string; name?: string }[];
  /** Rend le motif d'echec, ou null si la reponse est passee. */
  onRepondre: (id: string, reponse: string, projet: string | null) => Promise<string | null>;
  ordres: OrderView[];
  /** Decision depliee. `null` = file au repos, aucune depliee. */
  selection: string | null;
  onSelection: (id: string | null) => void;
  onDecide: (id: string, d: "approved" | "denied") => void;
  onOuvrirAgent: (slug: string) => void;
  onOuvrirOrdre: (o: OrderView) => void;
  /** Le lien "Planning ->" du ciel : ouvre l'onglet Planning. */
  onVoirPlanning?: () => void;
}) {
  const file = fileDApprobation(approvals);
  const depliee = selection ? file.find((d) => d.approval_id === selection) : null;

  // Ordres a l'arret derriere une decision : on les cherche par l'agent, seul
  // lien mesure entre une demande d'approbation et un ordre. Quand l'agent n'a
  // aucun ordre connu, le compte est NON MESURE - pas zero.
  const avalDe = (d: ApprovalEntry): number | null => {
    const siens = ordres.filter((o) => o.to === d.agent && o.status !== "done");
    if (!siens.length) return null;
    return siens.reduce((n, o) => n + o.aval_bloque, 0);
  };

  // Etat "milieu" de la home : file d'approbation vide ET aucun ordre bloque ni
  // en cours. Dans ce cas la home se reduit au registre des agents (rendu en
  // permanence plus bas) et le milieu ne prend pas de place (allegement 04/09).
  // !o.clos (04/09, chantier en-cours-orphelins) : une carte close disparait de
  // la home comme d'une colonne du planning. Meme invariant que colonnes-planning
  // (En cours / Bloquee honorent clos) - clore un orphelin (order-ack sans
  // order-done jamais) le retire des deux surfaces d'un coup. Reversible via
  // fiche -> Rouvrir depuis le toggle archivees du planning.
  const bloques = ordres.filter((o) => o.status === "blocked" && !o.clos);
  const enCours = ordres.filter((o) => (o.status === "dispatched" || o.status === "acked") && !o.clos);
  // Depuis le lot 1b, le milieu est vide AUSSI quand des demandes attendent
  // sans etre depliees : elles vivent dans le bandeau d'accord, plus haut, et
  // la cascade ne se montre que file vide (elle dit "rien n'attend").
  const milieuVide = file.length === 0 ? bloques.length === 0 && enCours.length === 0 : !depliee;

  return (
    <main data-surface="accueil" className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* LE CIEL (refonte V7, lot 1a) : la rangee haute de la maquette, tout
          en haut de la home, au-dessus des arbitrages, de la file et du registre.
          Horloge, agenda, emails et notes reels ; porte `tableau-de-bord`. */}
      <TableauDeBord onVoirPlanning={onVoirPlanning} />
      {/* LA CHARNIERE DES DECISIONS (refonte V7, lot 1b) : entre le ciel et la
          flotte, l'accord, les arbitrages, puis la cascade ou la file depliee.
          C'est CE QUI DEFILE quand la fenetre est courte (spec V7 §2) : la zone
          prend la hauteur de son contenu et defile au-dela, et le registre garde
          sa legende et une ligne et demie. Mesure du 11/09 (premier run de
          verify:accord) : sans elle, a 1440 x 900 avec deux arbitrages, la file
          depliee passait sous le registre, et "Replier la file" ne recevait plus
          le clic. */}
      <div data-charniere className="flex min-h-0 flex-[0_1_auto] flex-col overflow-y-auto">
      {/* LE BANDEAU D'ACCORD : toujours monte, meme file vide - il garde la
          memoire de ce qui est deja arrive (BandeauAccord.tsx). Masque quand la
          file est depliee par Detail, qui la remplace plus bas. */}
      <BandeauxAccord
        file={file}
        agents={agents}
        observed={observed}
        channels={channels}
        masque={!!depliee}
        onDecide={onDecide}
        onDetail={onSelection}
      />
      {/* Bande masquee quand aucun arbitrage n'attend (et quand non mesure) :
          la surface reste, seule sa visibilite est gatee (decision Matteo 04/09). */}
      {compteEnAttente(arbitrages) > 0 && (
        <BandeArbitrages
          arbitrages={arbitrages}
          agents={agents}
          projets={projets}
          onRepondre={onRepondre}
        />
      )}
      <div className={milieuVide ? "flex-none" : "flex min-h-0 flex-1 flex-col"}>
        {file.length === 0 ? (
          <Vide bloques={bloques} enCours={enCours} onOuvrirOrdre={onOuvrirOrdre} />
        ) : depliee ? (
          // FILE PLEINE : la tete depliee, les autres en colonne.
          <div className="grid min-h-0 flex-1 grid-cols-[300px_1fr]">
            <div className="flex min-h-0 flex-col border-r border-rk-line">
              <div className="flex flex-none items-baseline justify-between border-b border-rk-line px-4 py-3">
                <span className="rk-libelle">File</span>
                <span className="rk-libelle">{file.length}</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {file.map((d, i) => (
                  <LigneFile
                    key={d.approval_id}
                    demande={d}
                    agent={agents[d.agent]}
                    rang={i + 1}
                    actif={d.approval_id === selection}
                    onOuvrir={() => onSelection(d.approval_id)}
                  />
                ))}
              </div>
              <button type="button" onClick={() => onSelection(null)} className="rk-btn-3 m-4">
                Replier la file
              </button>
            </div>
            <DecisionDepliee
              demande={depliee}
              agent={agents[depliee.agent]}
              avalBloque={avalDe(depliee)}
              onDecide={onDecide}
            />
          </div>
        ) : (
          // FILE AU REPOS (lot 1b) : plus rien au milieu. Les demandes sont dans
          // le bandeau d'accord, a la charniere du ciel (BandeauxAccord, plus
          // haut), avec les memes gestes : le verbe reel et Detail. Le milieu se
          // replie (`milieuVide`) et le registre remonte.
          null
        )}
      </div>
      {/* L'ACCUEIL AU REPOS (lot 1b, arbitrage Jarvis du 11/09) : seulement
          quand RIEN n'attend - ni accord, ni arbitrage, ni ordre bloque ou en
          cours. La zone a vecu (db5c725) et ete retiree (b50680d) : voir
          l'en-tete de ReposAccueil.tsx. Elle se retire d'elle-meme si ses trois
          colonnes mesurees sont vides. */}
      {file.length === 0 && milieuVide && compteEnAttente(arbitrages) === 0 && (
        <ReposAccueil
          ordres={ordres}
          order={order}
          agents={agents}
          activite={activite}
          onOuvrirOrdre={onOuvrirOrdre}
          onOuvrirAgent={onOuvrirAgent}
        />
      )}
      </div>

      <Registre
        order={order}
        agents={agents}
        observed={observed}
        activite={activite}
        approvals={approvals}
        onOuvrirAgent={onOuvrirAgent}
      />
    </main>
  );
}

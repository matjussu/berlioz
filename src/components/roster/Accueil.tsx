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
import type { TraficMessage } from "@/hooks/useRoster";
// LE CONTRAT PARTAGE AVEC LE TELEPHONE. Fichier physique unique : la selection
// de ce qui attend, la phrase du vide et le libelle d'un rattachement absent
// sont les MEMES des deux cotes. Les redire ici rouvrirait la divergence que
// `etat-ordre.mjs` a fermee apres douze heures de comptes contradictoires.
import { lectureArbitrages, libelleRattachement } from "@/lib/arbitrage.mjs";
import { statutAffiche } from "@/lib/etat-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatRelative, formatTokens } from "@/lib/format";
import { maintenant } from "@/lib/horloge";
import { verbeDecision } from "@/lib/verbeDecision";
import { useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import { BandeActivite } from "./BandeActivite";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";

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
  onDecide: (id: string, d: "approved" | "denied", scope?: "once" | "always") => void;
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
            onClick={() => onDecide(demande.approval_id, "approved", "once")}
            className="rk-btn"
          >
            {v.faire}
          </button>
          {/* La regle durable n'est JAMAIS le geste par defaut, et jamais
              offerte seule : elle est visible et revocable des sa naissance,
              dans Reglages puis Regles. */}
          <button
            type="button"
            onClick={() => onDecide(demande.approval_id, "approved", "always")}
            title="Crée une règle durable, visible et révocable dans Réglages puis Règles"
            className="rk-btn-2"
          >
            {v.toujours}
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
// ELLE SE VOIT MEME VIDE, contrairement a la file. C'est la seule promesse
// litterale du chantier : rien ne se perd. Une bande qui disparait a vide se
// lirait aussi bien « rien n'attend » que « ce bloc ne s'affiche plus », et la
// seconde lecture est precisement celle qu'on ne pourrait plus faire une fois
// le bloc absent.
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
    <li data-arbitrage={a.id} className="flex items-start gap-3">
      <AgentAvatar slug={a.agent} taille={28} etat="attente" />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[1.4] text-rk-bright">
          <span className="font-semibold">{agents[a.agent]?.name ?? a.agent}</span> {a.question}
        </p>
        <p className="rk-libelle mt-1">
          {formatRelative(a.cree_le)} · {libelleRattachement(a)}
          {a.bloquant ? " · bloque l'agent" : ""}
        </p>
        <p className="mt-1 text-[13px] leading-[1.5] text-rk-strong">
          Il recommande : {a.recommandation}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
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

// FIL DE VISIBILITE (C6) : le trafic AGENT->AGENT recent, en bande sous le
// registre. C'est une VUE derivee des evenements bus.message (captes dans le
// reducer), jamais une source : on montre qui a ecrit a qui, quand. N'y figurent
// QUE les messages agent->agent - les entrees humaines/canal ont la Conversation.
function BandeTrafic({ trafic, agents }: { trafic: TraficMessage[]; agents: Record<string, AgentStatus> }) {
  // Le plus RECENT en haut : on lit un fil du haut vers le bas.
  const lignes = [...trafic].reverse();
  const nom = (slug: string) => agents[slug]?.name ?? slug;
  return (
    <section data-surface="trafic-agents" className="flex flex-none flex-col border-t border-rk-rule">
      <div className="flex flex-none items-baseline gap-3 border-b border-rk-line px-6 py-2.5">
        <span className="rk-libelle-fort">Trafic inter-agents</span>
        <span className="rk-libelle" data-compte-trafic={lignes.length}>
          {lignes.length === 0
            ? "aucun échange récent"
            : `${lignes.length} échange${lignes.length > 1 ? "s" : ""} récent${lignes.length > 1 ? "s" : ""}`}
        </span>
      </div>
      {lignes.length === 0 ? (
        // ETAT VIDE HONNETE : rien n'est passe entre agents, on le dit.
        <p className="rk-libelle px-6 py-3 text-rk-dim">Aucun échange récent entre agents.</p>
      ) : (
        <div className="max-h-44 overflow-y-auto">
          {lignes.map((t) => (
            <div
              key={t.id}
              data-trafic-ligne
              className="grid grid-cols-[1fr_auto] items-baseline gap-4 border-b border-rk-line px-6 py-1.5"
            >
              <span className="min-w-0 truncate text-[12px] text-rk-text">
                <span className="text-rk-bright">{nom(t.from)}</span>
                <span className="mx-2 text-rk-dim">{"->"}</span>
                <span className="text-rk-bright">{nom(t.to)}</span>
                <span className="rk-libelle-fin ml-3">{t.type}</span>
              </span>
              <span className="rk-libelle-fin">{formatRelative(t.at)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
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
    <section
      data-surface="arbitrages"
      data-genre={lecture.genre}
      className="flex-none border-b border-rk-line px-7 py-4"
    >
      <div className="flex items-baseline gap-3">
        <span className="rk-libelle-fort">Arbitrages</span>
        <span className="rk-libelle" data-compte-arbitrages={lecture.items.length}>
          {lecture.items.length}
        </span>
      </div>
      {lecture.genre === "plein" ? (
        <ul className="mt-3 flex flex-col gap-4">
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
  const bloques = ordres.filter((o) => o.status === "blocked");
  const enCours = ordres.filter((o) => o.status === "dispatched" || o.status === "acked");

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
        <Repos
          ordres={ordres}
          order={order}
          agents={agents}
          activite={activite}
          onOuvrirOrdre={onOuvrirOrdre}
          onOuvrirAgent={onOuvrirAgent}
          entete={false}
        />
      </div>
    );
  }

  // AU REPOS COMPLET : rien ne bloque, rien n'est en cours.
  //
  // L'espace etait vide et il est grand. Ce qu'on y met est arbitre : PAS de
  // phrase inspirante - Matteo l'a envisagee puis abandonnee, parce que la
  // charte se termine par "le reste est du decor" et que l'ecran qu'on regarde
  // le matin en confiance est le pire endroit pour ce qui ne dit rien.
  //
  // On y met donc du MESURE, et seulement ce qu'on ne va chercher nulle part
  // ailleurs : ce qui a ete livre pendant qu'on ne regardait pas, ce qui
  // approche de son echeance, quel agent s'est tu depuis longtemps.
  //
  // AUCUN VERMILLON ICI. Il marque ce sur quoi on peut ou doit agir ; ces
  // trois colonnes sont des valeurs passives - un agent silencieux n'est pas
  // un appel a l'action, c'est une information. Mettre du vermillon sur
  // "silencieux depuis 3 j" en ferait une alarme permanente, et une alarme
  // permanente cesse d'etre lue.
  return (
    <Repos
      ordres={ordres}
      order={order}
      agents={agents}
      activite={activite}
      onOuvrirOrdre={onOuvrirOrdre}
      onOuvrirAgent={onOuvrirAgent}
    />
  );
}

// ---------------------------------------------------------------------------
// AU REPOS - trois mesures qu'on ne va chercher nulle part ailleurs
//
// DIMENSIONNE POUR CROITRE. Trois agents aujourd'hui, davantage demain : les
// colonnes bornent a quatre lignes et DISENT combien restent, plutot que de
// laisser une liste s'allonger jusqu'a redevenir illisible. Le "+N autres"
// est une mesure, pas un ornement.
// ---------------------------------------------------------------------------

/** Bornes de temps, ecrites une fois et affichees a l'utilisateur. Une fenetre
 *  choisie en silence produirait un "livre recemment" que personne ne peut
 *  interpreter. */
const FENETRE_LIVRAISON_H = 12;
const FENETRE_ECHEANCE_H = 48;
const SILENCE_MIN_H = 6;
const MAX_LIGNES = 4;

function Colonne({
  id,
  titre,
  precision,
  vide,
  children,
  reste,
}: {
  id: string;
  titre: string;
  precision: string;
  vide: boolean;
  children: React.ReactNode;
  reste: number;
}) {
  return (
    <div data-colonne={id} className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="flex items-baseline gap-2.5 border-b border-rk-line pb-2">
        <span className="rk-libelle">{titre}</span>
        <span className="rk-libelle-fin">{precision}</span>
      </div>
      {/* UN ETAT VIDE EST UNE MESURE, et il se dit. "Rien" et "je ne sais pas"
          ne se confondent pas : ici on SAIT qu'il n'y a rien. */}
      {vide ? <span className="rk-libelle-fin">aucun</span> : children}
      {reste > 0 && <span className="rk-libelle-fin">+ {reste} autre{reste > 1 ? "s" : ""}</span>}
    </div>
  );
}

function Repos({
  ordres,
  order,
  agents,
  activite,
  onOuvrirOrdre,
  onOuvrirAgent,
  entete = true,
}: {
  ordres: OrderView[];
  order: string[];
  agents: Record<string, AgentStatus>;
  activite: Record<string, ActiviteView>;
  onOuvrirOrdre: (o: OrderView) => void;
  onOuvrirAgent: (slug: string) => void;
  /** Faux quand une cascade porte deja le titre juste au-dessus : le repeter
   *  ferait lire deux fois la meme phrase sur un ecran qui doit respirer. */
  entete?: boolean;
}) {
  // L'horloge du test est epinglee hors harnais : on passe par elle et jamais
  // par `Date.now()`, sinon ces trois colonnes rendraient des valeurs
  // differentes a chaque execution et saliraient les captures.
  const now = maintenant();
  const heures = (iso: string | null | undefined) =>
    iso ? (now - new Date(iso).getTime()) / 3_600_000 : null;

  // 1. LIVRE PENDANT QU'ON NE REGARDAIT PAS.
  const livres = ordres
    .filter((o) => o.done_at && (heures(o.done_at) ?? Infinity) <= FENETRE_LIVRAISON_H)
    .sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));

  // 2. ECHEANCE QUI APPROCHE. Un ordre deja livre n'a plus d'echeance qui
  //    compte : le rappeler ferait une liste qui ne se vide jamais.
  const echeances = ordres
    .filter((o) => o.status !== "done" && o.deadline)
    .map((o) => ({ o, dans: -(heures(o.deadline) ?? 0) }))
    .filter((e) => e.dans <= FENETRE_ECHEANCE_H)
    .sort((a, b) => a.dans - b.dans);

  // 3. AGENTS SILENCIEUX.
  //
  // "Silencieux" se mesure sur la DERNIERE ENTREE du journal d'activite. Un
  // agent dont l'activite n'est PAS mesuree n'est pas silencieux : on ne sait
  // pas. Les deux ne se confondent pas, et l'ecran le dit - c'est exactement
  // la regle "aucune valeur non mesuree rendue comme mesuree".
  const silencieux = order
    .map((slug) => {
      const a = activite[slug];
      const derniere = a?.entrees?.length ? a.entrees[a.entrees.length - 1].at : null;
      return { slug, mesure: Boolean(a?.mesure), h: heures(derniere) };
    })
    .filter((x) => x.mesure && x.h !== null && x.h >= SILENCE_MIN_H)
    .sort((a, b) => (b.h ?? 0) - (a.h ?? 0));
  const sansMesure = order.filter((slug) => !activite[slug]?.mesure);

  return (
    <div
      data-surface="accueil-repos"
      className={[
        "flex min-h-0 flex-col px-7 py-6",
        entete ? "flex-1" : "flex-none border-t border-rk-line",
      ].join(" ")}
    >
      {entete && (
        <span className="rk-libelle-fort flex-none">Rien n'attend votre décision</span>
      )}
      <div className={`flex min-h-0 gap-10 overflow-y-auto ${entete ? "mt-6 flex-1" : ""}`}>
        <Colonne
          id="livre"
          titre="Livré"
          precision={`${FENETRE_LIVRAISON_H} dernières heures`}
          vide={livres.length === 0}
          reste={Math.max(0, livres.length - MAX_LIGNES)}
        >
          {livres.slice(0, MAX_LIGNES).map((o) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex items-baseline gap-2.5 text-left transition-colors hover:text-rk-bright"
            >
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-rk-text">{o.title}</span>
              <span className="rk-libelle-fin flex-none tabular-nums">
                {formatRelative(o.done_at)}
              </span>
            </button>
          ))}
        </Colonne>

        <Colonne
          id="echeance"
          titre="Échéance"
          precision={`dans moins de ${FENETRE_ECHEANCE_H} h`}
          vide={echeances.length === 0}
          reste={Math.max(0, echeances.length - MAX_LIGNES)}
        >
          {echeances.slice(0, MAX_LIGNES).map(({ o }) => (
            <button
              key={o.order_id}
              type="button"
              onClick={() => onOuvrirOrdre(o)}
              className="flex items-baseline gap-2.5 text-left transition-colors hover:text-rk-bright"
            >
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-rk-text">{o.title}</span>
              <span className="rk-libelle-fin flex-none tabular-nums">
                {formatRelative(o.deadline)}
              </span>
            </button>
          ))}
        </Colonne>

        <Colonne
          id="silencieux"
          titre="Silencieux"
          precision={`depuis plus de ${SILENCE_MIN_H} h`}
          vide={silencieux.length === 0 && sansMesure.length === 0}
          reste={Math.max(0, silencieux.length - MAX_LIGNES)}
        >
          <>
            {silencieux.slice(0, MAX_LIGNES).map((x) => (
              <button
                key={x.slug}
                type="button"
                data-silence="mesure"
                onClick={() => onOuvrirAgent(x.slug)}
                className="flex items-baseline gap-2.5 text-left transition-colors hover:text-rk-bright"
              >
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-rk-text">
                  {agents[x.slug]?.name ?? x.slug}
                </span>
                <span className="rk-libelle-fin flex-none tabular-nums">
                  {/* Pas de `.at(-1)` : la cible TypeScript du projet est
                      anterieure a ES2022 et il n'existe pas. L'indexation
                      explicite dit la meme chose et compile. */}
                  {formatRelative(
                    (() => {
                      const e = activite[x.slug]?.entrees;
                      return e && e.length ? e[e.length - 1].at : null;
                    })(),
                  )}
                </span>
              </button>
            ))}
            {/* NON MESURE, dit et non tu. Un agent sans journal n'est pas un
                agent silencieux : le ranger avec les silencieux serait
                affirmer une mesure qu'on n'a pas. */}
            {sansMesure.map((slug) => (
              <div key={slug} data-silence="non-mesure" className="flex items-baseline gap-2.5">
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-rk-dim">
                  {agents[slug]?.name ?? slug}
                </span>
                <NonMesure quoi={`Activité de ${agents[slug]?.name ?? slug}`} />
              </div>
            ))}
          </>
        </Colonne>
      </div>
    </div>
  );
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
    <div className="flex min-h-0 flex-[1.1] flex-col border-t border-rk-rule">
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
  arbitrages,
  projets,
  onRepondre,
  ordres,
  selection,
  onSelection,
  onDecide,
  onOuvrirAgent,
  onOuvrirOrdre,
  trafic,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, ApprovalEntry[]>;
  /** Tous les arbitrages, sans filtre. `null` = non mesure, jamais "aucun". */
  arbitrages: Arbitrage[] | null;
  /** Le trafic AGENT->AGENT recent, pour la bande de visibilite (C6). */
  trafic: TraficMessage[];
  projets: { slug: string; name?: string }[];
  /** Rend le motif d'echec, ou null si la reponse est passee. */
  onRepondre: (id: string, reponse: string, projet: string | null) => Promise<string | null>;
  ordres: OrderView[];
  /** Decision depliee. `null` = file au repos, aucune depliee. */
  selection: string | null;
  onSelection: (id: string | null) => void;
  onDecide: (id: string, d: "approved" | "denied", scope?: "once" | "always") => void;
  onOuvrirAgent: (slug: string) => void;
  onOuvrirOrdre: (o: OrderView) => void;
}) {
  const file = Object.values(approvals).flat();
  const depliee = selection ? file.find((d) => d.approval_id === selection) : null;

  // Ordres a l'arret derriere une decision : on les cherche par l'agent, seul
  // lien mesure entre une demande d'approbation et un ordre. Quand l'agent n'a
  // aucun ordre connu, le compte est NON MESURE - pas zero.
  const avalDe = (d: ApprovalEntry): number | null => {
    const siens = ordres.filter((o) => o.to === d.agent && o.status !== "done");
    if (!siens.length) return null;
    return siens.reduce((n, o) => n + o.aval_bloque, 0);
  };

  return (
    <main data-surface="accueil" className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <BandeArbitrages
        arbitrages={arbitrages}
        agents={agents}
        projets={projets}
        onRepondre={onRepondre}
      />
      <div className="flex min-h-0 flex-1 flex-col">
        {file.length === 0 ? (
          <Vide
            ordres={ordres}
            order={order}
            agents={agents}
            activite={activite}
            onOuvrirOrdre={onOuvrirOrdre}
            onOuvrirAgent={onOuvrirAgent}
          />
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
          // FILE AU REPOS : tout est liste, rien n'est deplie.
          <div className="flex min-h-0 flex-1 flex-col">
            {file.map((d) => {
              const v = verbeDecision(d.action_kind);
              return (
                <div
                  key={d.approval_id}
                  className="grid flex-1 grid-cols-[48px_1fr_auto] items-center gap-5 border-b border-rk-line px-6"
                >
                  <AgentAvatar slug={d.agent} taille={40} etat="attente" />
                  <h2 className="min-w-0 text-[15px] leading-[1.4] font-semibold text-rk-bright">
                    <span className="font-bold">{agents[d.agent]?.name ?? d.agent}</span> {d.title}
                  </h2>
                  <div className="flex flex-none gap-2">
                    <button
                      type="button"
                      onClick={() => onDecide(d.approval_id, "approved", "once")}
                      className="rk-btn"
                    >
                      {v.faire}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelection(d.approval_id)}
                      className="rk-btn-3"
                    >
                      Détail
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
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
      {/* FIL DE VISIBILITE (C6) : bande du trafic agent->agent, sous le registre,
          glanceable, facon BandeArbitrages. Toujours presente (etat vide honnete). */}
      <BandeTrafic trafic={trafic} agents={agents} />
    </main>
  );
}

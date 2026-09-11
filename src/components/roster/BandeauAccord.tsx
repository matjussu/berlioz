// LE BANDEAU D'ACCORD - refonte V7, lot 1b.
//
// Zone 4 de la maquette (`berlioz-home.html` l.255-296 et l.894-906), a la
// charniere entre le ciel et la flotte : un lisere orange, l'avatar, "[ Accord
// requis ] · agent", la phrase de l'action en Archivo, le VERBE REEL
// (`verbeDecision`, jamais "Accepter") et Detail. La ligne "Recu 15:58 · 12
// fichiers · tests OK" de la maquette est remplacee par le bloc "pourquoi
// maintenant" (spec V7 §3), qui ne porte que du mesure : c'est lib/accord.mjs
// qui decide de ce qui se dit, ce composant ne fait que le mettre en forme.
//
// DORMANT EN PRODUCTION, et ce n'est pas un defaut de ce composant. Depuis le
// retrait des regles durables (PR #126, 04/09), `hub.request` n'a plus de
// producteur vivant : le gate canUseTool n'est pas appele en permissionMode
// "auto" (mesure du 20/07, sidecar/src/agent-child.mjs l.529), et le push de
// supervisor.mjs l.740 relaie une demande existante, il n'en cree pas. Seul
// `approval.seed`, appele par les vecteurs, remplit la file (lu le 11/09 ; voir
// aussi lib/accueil-file.mjs). Le jour ou une source la remplit de nouveau, le
// bandeau la montre.
//
// DEUX TRANSITIONS D'ETAT (spec V7 §2, fluidite), chacune portee par un FAIT :
//  - l'ARRIVEE d'une demande apparue apres le premier rendu : le bandeau se
//    deroule depuis le ciel, en six crans ;
//  - la SORTIE d'une demande tranchee : elle reste 0,9 s a l'ecran, attenuee et
//    barree comme dans la maquette (`.approval.done`), avec la decision que le
//    MOTEUR a enregistree (`approval.decided` / `approval.expired`), jamais
//    celle du bouton. Une decision prise sur le telephone s'efface donc avec sa
//    verite, et un clic que le moteur refuse ne s'efface pas du tout.
// Sous `prefers-reduced-motion` ou fenetre cachee : coupe franche, ni deroule ni
// fantome.
//
// LE COMPOSANT RESTE MONTE QUAND LA FILE EST VIDE. C'est la ou arrive la
// plupart des demandes : demonte, il perdrait la memoire de ce qu'il a deja vu,
// et la premiere demande apres un moment de calme n'arriverait jamais - elle
// serait simplement la.

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import { agentHost } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { LIBELLES_ISSUE, arrivees, issueAccord, lignesPourquoi } from "@/lib/accord.mjs";
import type { IssueAccord, LignePourquoi } from "@/lib/accord.mjs";
import { verbeDecision } from "@/lib/verbeDecision";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatClock } from "@/lib/format";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { AgentAvatar } from "./AgentAvatar";
import { mentionRelais } from "./ApprovalCard";
import { useHeureMinute } from "./Horloge";

const POURQUOI_SABOTE = uiSabotaged("pourquoi-invente");
const ISSUE_SABOTEE = uiSabotaged("accord-issue-toujours-autorise");

/** Le deroule d'une arrivee (CSS `rk-accord-arrive`, six crans). */
const DUREE_ARRIVEE_MS = 360;
/** Le temps qu'un accord tranche reste a l'ecran, barre, avant de partir. */
const DUREE_SORTIE_MS = 900;
/** Sous la tete, combien de demandes en forme courte avant "+N autres". */
const MAX_COURTS = 2;

const RISQUE: Record<string, string> = {
  high: "Action sensible",
  medium: "Action à confirmer",
  low: "Action courante",
};

/** "dans 24 min", "dans 2 h", "échue" : l'expiration dite en temps restant. */
function tempsRestant(iso: string, t: number): string {
  const ms = Date.parse(iso) - t;
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "échue";
  const min = Math.ceil(ms / 60000);
  return min < 60 ? `dans ${min} min` : `dans ${Math.floor(min / 60)} h`;
}

function Pourquoi({
  demande,
  lignes,
  channel,
  t,
}: {
  demande: ApprovalEntry;
  lignes: LignePourquoi[];
  channel: ChannelView | undefined;
  t: number;
}) {
  const ligne = (l: LignePourquoi) => {
    switch (l.cle) {
      case "commande":
        return (
          <>
            <code className="rk-pourquoi-code">{l.commande}</code>
            {l.dossier && <span className="rk-pourquoi-fin"> dans {l.dossier}</span>}
          </>
        );
      case "dossier":
        return <span>{l.dossier}</span>;
      case "plan":
        return (
          <span>
            étape {l.etape} sur {l.total}
            {l.en_cours ? ` · ${l.en_cours}` : ""}
          </span>
        );
      case "outils":
        return <span>{l.noms.join(", ")}</span>;
      case "risque":
        return (
          <span>
            {RISQUE[l.risque]}
            {l.motif ? ` · ${l.motif}` : ""}
          </span>
        );
      case "expiration":
        return (
          <span>
            {tempsRestant(l.a, t)} · {formatClock(l.a)}
          </span>
        );
      case "relais": {
        const m = mentionRelais(demande.relaye_vers, channel);
        return m ? <span className={m.alerte ? "text-rk-accent-txt" : undefined}>{m.texte}</span> : null;
      }
    }
  };
  const TITRES: Record<LignePourquoi["cle"], string> = {
    commande: "Commande",
    dossier: "Dossier",
    plan: "Plan",
    outils: "Derniers outils",
    risque: "Risque",
    expiration: "Expire",
    relais: "Téléphone",
  };
  return (
    <div className="rk-pourquoi" data-pourquoi>
      <span className="rk-libelle-fort">Pourquoi maintenant</span>
      <dl>
        {lignes.map((l) => (
          <Fragment key={l.cle}>
            <dt>{TITRES[l.cle]}</dt>
            <dd data-ligne={l.cle}>{ligne(l)}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}

function Bandeau({
  demande,
  agent,
  observe,
  channel,
  complet,
  arrive,
  issue,
  t,
  onDecide,
  onDetail,
}: {
  demande: ApprovalEntry;
  agent: AgentStatus | undefined;
  observe: ObservedState | undefined;
  channel: ChannelView | undefined;
  /** La tete porte le bloc "pourquoi maintenant" ; les suivantes sont courtes. */
  complet: boolean;
  arrive: boolean;
  /** Tranchee par le moteur : le bandeau s'efface avec cette decision. */
  issue: IssueAccord | undefined;
  t: number;
  onDecide: (id: string, d: "approved" | "denied") => void;
  onDetail: (id: string) => void;
}) {
  const v = verbeDecision(demande.action_kind);
  const nom = agent?.name ?? demande.agent;
  const lignes = complet ? lignesPourquoi(demande, observe, { sabote: POURQUOI_SABOTE }) : [];
  const classes = ["rk-accord", arrive && "rk-accord--arrive", issue && "rk-accord--sortant"].filter(Boolean).join(" ");
  return (
    <section
      data-accord={demande.approval_id}
      data-arrive={arrive ? "" : undefined}
      data-issue={issue}
      aria-label={`Accord requis : ${nom}`}
      className={classes}
    >
      <AgentAvatar slug={demande.agent} taille={40} etat="attente" />
      <div className="min-w-0">
        <span className="rk-accord-lbl">[ Accord requis ] · {nom}</span>
        <div className="rk-accord-msg">{demande.title}</div>
        <div className="rk-accord-meta">
          Reçu {formatClock(demande.created_at)}
          {v.nature ? ` · ${v.nature}` : ""}
        </div>
        {lignes.length > 0 && <Pourquoi demande={demande} lignes={lignes} channel={channel} t={t} />}
      </div>
      <div className="rk-accord-actions">
        {issue ? (
          <span role="status" className="rk-accord-issue">
            {LIBELLES_ISSUE[issue]}
          </span>
        ) : (
          <>
            <button type="button" onClick={() => onDecide(demande.approval_id, "approved")} className="rk-btn">
              {v.faire}
            </button>
            <button type="button" onClick={() => onDetail(demande.approval_id)} className="rk-btn-2">
              Détail
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Les demandes qui attendent, a la charniere du ciel et de la flotte. `masque` :
 * la file est depliee ailleurs (Detail) ; le composant reste monte pour garder
 * sa memoire des arrivees et ses fantomes.
 */
export function BandeauxAccord({
  file,
  agents,
  observed,
  channels,
  masque,
  onDecide,
  onDetail,
}: {
  file: ApprovalEntry[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  channels: Record<string, ChannelView>;
  masque: boolean;
  onDecide: (id: string, d: "approved" | "denied") => void;
  onDetail: (id: string) => void;
}) {
  const visible = useFenetreVisible();
  const reduit = useMouvementReduit();
  const anime = visible && !reduit;
  // L'heure de la barre et du ciel : l'expiration se relit avec elles.
  const { t } = useHeureMinute();

  const ids = file.map((d) => d.approval_id);
  const cleIds = ids.join("|");
  const fileRef = useRef(file);
  fileRef.current = file;
  const animeRef = useRef(anime);
  animeRef.current = anime;
  const minuteries = useRef(new Set<number>());
  useEffect(() => {
    const m = minuteries.current;
    return () => m.forEach((id) => window.clearTimeout(id));
  }, []);
  const plusTard = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      minuteries.current.delete(id);
      fn();
    }, ms);
    minuteries.current.add(id);
  };

  // --- LA SORTIE : un fait du moteur, pas un clic -------------------------
  // Deux liberations, toujours : la demande quitte la file (le moteur l'a
  // retiree) ET le fantome expire. Un fantome sans minuterie survivrait a son
  // evenement ; une minuterie sans fait effacerait une demande encore ouverte.
  const [sortants, setSortants] = useState<Record<string, { demande: ApprovalEntry; issue: IssueAccord }>>({});
  useEffect(
    () =>
      agentHost.onEvent((ev) => {
        const r = issueAccord(ev as { event?: string; params?: { approval_id?: string; decision?: string } }, {
          sabote: ISSUE_SABOTEE,
        });
        if (!r || !animeRef.current) return;
        const demande = fileRef.current.find((d) => d.approval_id === r.id);
        if (!demande) return;
        setSortants((s) => ({ ...s, [r.id]: { demande, issue: r.issue } }));
        plusTard(
          () =>
            setSortants((s) => {
              const { [r.id]: _parti, ...reste } = s;
              return reste;
            }),
          DUREE_SORTIE_MS,
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // --- L'ARRIVEE : ce qui n'etait pas la au rendu precedent ----------------
  // En effet de MISE EN PAGE : la classe est posee avant la peinture, sinon le
  // bandeau apparaitrait une image entier avant de se derouler.
  const vus = useRef<Set<string> | null>(null);
  const [arrivants, setArrivants] = useState<ReadonlySet<string>>(() => new Set());
  useLayoutEffect(() => {
    const nouveaux = anime ? arrivees(vus.current, ids) : [];
    vus.current = new Set([...(vus.current ?? []), ...ids]);
    if (!nouveaux.length) return;
    setArrivants((a) => new Set([...a, ...nouveaux]));
    plusTard(
      () =>
        setArrivants((a) => {
          const b = new Set(a);
          nouveaux.forEach((id) => b.delete(id));
          return b;
        }),
      DUREE_ARRIVEE_MS + 100,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleIds, anime]);

  const fantomes = Object.values(sortants).filter((s) => !ids.includes(s.demande.approval_id));
  if (masque || (file.length === 0 && fantomes.length === 0)) return null;

  const [tete, ...suite] = file;
  const courts = suite.slice(0, MAX_COURTS);
  const reste = suite.length - courts.length;
  const bandeau = (d: ApprovalEntry, complet: boolean, issue?: IssueAccord) => (
    <Bandeau
      key={d.approval_id}
      demande={d}
      agent={agents[d.agent]}
      observe={observed[d.agent]}
      channel={Object.values(channels).find((c) => c.agent === d.agent)}
      complet={complet}
      arrive={arrivants.has(d.approval_id)}
      issue={issue ?? sortants[d.approval_id]?.issue}
      t={t}
      onDecide={onDecide}
      onDetail={onDetail}
    />
  );
  return (
    <div data-bandeau-accords className="flex-none">
      {fantomes.map((s) => bandeau(s.demande, false, s.issue))}
      {tete && bandeau(tete, true)}
      {courts.map((d) => bandeau(d, false))}
      {reste > 0 && (
        <button type="button" onClick={() => onDetail(suite[MAX_COURTS].approval_id)} className="rk-accord-plus">
          + {reste} autre{reste > 1 ? "s" : ""} demande{reste > 1 ? "s" : ""} · voir la file
        </button>
      )}
    </div>
  );
}

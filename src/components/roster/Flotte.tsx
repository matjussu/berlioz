// LA FLOTTE - refonte V7, lot 1c.
//
// Zone 5 de la maquette (`berlioz-home.html` l.580-688 et l.909-962) : une
// ligne par agent, grille 260 / 1fr / 130 - qui il est (avatar, nom, role,
// etat), ce qu'il fait (le sismographe), ce qu'il coute (jetons, depuis ou
// arret). Clic : le panneau de l'agent, comme le registre d'avant.
//
// CE QUI SE DIT vit dans lib/flotte.mjs, pur et teste : l'etat de ligne, le
// traceur, la colonne de droite, les transitions. Ce composant met en forme.
//
// LE SISMOGRAPHE : un axe, onze graduations, et les appels d'outil du journal -
// ecrit vers le haut, lit vers le bas, delegue a cheval et creux (le motif de
// la bande d'avant, BandeActivite.tsx) ; le commit, barre orange a cheval sur
// l'axe (lot 1d, sens tranche cote moteur dans sens-outil.mjs). Un agent dont
// l'activite n'est pas mesuree garde la hachure du non-mesure : une bande vide
// se lirait "il n'a rien fait".
//
// ANIMATIONS CONTINUES - l'onde d'un agent en cours, le pouls d'une attente :
// coupees sous `prefers-reduced-motion` (CSS) et en pause quand la fenetre est
// cachee (`data-cache`, useFenetreVisible), comme les nuages du ciel. Elles
// animent `transform` et `opacity`, jamais une hauteur : l'egaliseur de la
// maquette anime `height`, ce qui recalcule la mise en page a chaque cran.
// Le budget est mesure par verify/budget.verif.mjs.
//
// TRANSITIONS D'ETAT (spec V7 §2) : un agent vivant qui s'arrete ou s'endort
// voit sa prise se debrancher ; un agent qui repart, son axe se rebrancher.
// Portees par le changement d'etat REEL (le statut du moteur), jamais par un
// clic, et coupees sous mouvement reduit comme fenetre cachee.
//
// ECARTS NOMMES A LA MAQUETTE :
//  - une ligne arretee passe a l'attenue du systeme (--rk-dim), pas a .5
//    d'opacite, qui ne tient pas le seuil AA ;
//  - "continu" n'a pas de source et ne s'ecrit pas (lib/flotte.mjs) ;
//  - le role d'un agent reste son plan quand il en a un (Progression), comme
//    le registre d'avant ; son etat est dit par la puce (ChipEtat, langage 1l) ;
//  - un agent arrete ou endormi GARDE ses traits des dix dernieres minutes,
//    attenues, par-dessus sa ligne de silence. La maquette ne dessine rien sur
//    une ligne coupee ; le registre d'avant les montrait, et les retirer serait
//    perdre une information sans decision (D7). Vu a l'oracle de la capture 01
//    du jeu berlioz (11/09) : Vigie, arretee, y perdait ses trois motifs.
//
// RETOUCHES D'ACCUEIL DU 12/09/2026 (ordre de Matteo, points 3, 6 et 7) :
//  - LA LEGENDE A ETE RETIREE (point 3). La tete portait "Agents · N",
//    "activite des 10 dernieres minutes" et "jetons · depuis" ; le compte
//    d'agents est deja en haut a droite de la barre haute, et les deux autres
//    libelles nommaient des colonnes que leur contenu nomme deja. ATTENTION,
//    c'etait aussi un REPERE DE VECTEUR : accord.verif.mjs et repos.verif.mjs
//    localisaient le registre en cherchant /^Agents · \d+$/. La porte stable
//    est `[data-flotte]`, et les vecteurs ont ete re-vises dessus au meme
//    commit - sans quoi ils auraient rougi sur un motif faux.
//  - L'ETAT ARRETE N'EST PLUS UNE TRAME DE TIRETS mais une LIGNE PLATE
//    ATTENUEE qui dit le silence (point 6). La classe a ete renommee
//    `rk-sismo-silence` : elle s'appelait `rk-sismo-tirets` et il n'y a plus de
//    tirets - un nom qui decrit ce que la chose ne fait plus attend d'etre cite.
//  - LA COLONNE DE DROITE D'UN AGENT ARRETE NE PORTE PLUS LE CREUX DES JETONS
//    (point 7). Le creux hachure du non-mesure y voisinait le mot "arret", et
//    deux marques grises l'une contre l'autre se lisaient comme une seule tache.
//    "arret" prend la ligne de tete, celle qui porte l'etat ; les jetons ne
//    s'affichent que s'ils sont MESURES. C'est un retrait D7 assume et borne aux
//    agents arretes : sur un agent VIVANT, des jetons non mesures gardent leur
//    creux, parce que la place est alors vide de tout autre sens et qu'un blanc
//    s'y lirait "zero".

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ActiviteView, AgentStatus, ObservedState } from "@/lib/agentHost";
import { FENETRE_MIN, droiteLigne, etatLigne, traceur, traitsSismo, transitionLigne } from "@/lib/flotte.mjs";
import type { EtatLigne } from "@/lib/flotte.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatClock, formatRelative, formatTokens } from "@/lib/format";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { AgentAvatar } from "./AgentAvatar";
import { ChipEtatAgent } from "./ChipEtat";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";
import { useHeureMinute } from "./Horloge";

const SABOTE = uiSabotaged("flotte-arret-muet");
/** Une transition d'etat : quatre crans, le temps de la voir. */
const DUREE_TRANSITION_MS = 520;

type Transition = "debranche" | "rebranche";

/** Les traits du journal, places sur la fenetre ; communs a tous les traceurs. */
function Traits({ traits }: { traits: { x: number; sens: string }[] }) {
  return (
    <>
      {traits.map((x, i) => (
        <span
          key={i}
          aria-hidden
          data-sens={x.sens}
          className={`rk-sismo-trait rk-sismo-trait--${x.sens}`}
          style={{ left: `${x.x}%` }}
        />
      ))}
    </>
  );
}

function Sismographe({ activite, etat, t }: { activite: ActiviteView | undefined; etat: EtatLigne | null; t: number }) {
  const tr = traceur(etat);
  const traits = traitsSismo(activite, t);
  const recit =
    traits === null
      ? "activité non mesurée"
      : traits.length
        ? `${traits.length} appel(s) d'outil sur les ${FENETRE_MIN} dernières minutes`
        : `aucune activité mesurée sur les ${FENETRE_MIN} dernières minutes`;
  if (tr === "coupe" || tr === "veille") {
    return (
      <span
        className={`rk-sismo rk-sismo--${tr}`}
        role="img"
        aria-label={`${tr === "coupe" ? "Arrêté : le signal est coupé" : "Endormi : le signal est en veille"} ; ${recit}`}
      >
        <span aria-hidden className="rk-sismo-silence" />
        <span aria-hidden className="rk-sismo-prise" />
        {traits && <Traits traits={traits} />}
      </span>
    );
  }
  return (
    <span className={`rk-sismo${tr ? ` rk-sismo--${tr}` : ""}`} role="img" aria-label={`Activité : ${recit}`}>
      {traits === null ? (
        <span aria-hidden className="rk-nm-creux rk-sismo-nm" />
      ) : (
        <>
          <span aria-hidden className="rk-sismo-axe" />
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i} aria-hidden className="rk-sismo-tic" style={{ left: `${i * 10}%` }} />
          ))}
          <Traits traits={traits} />
        </>
      )}
      {tr === "onde" && (
        <span aria-hidden className="rk-sismo-onde">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
      {tr === "pouls" && <span aria-hidden className="rk-sismo-pouls" />}
    </span>
  );
}

function Ligne({
  slug,
  agent,
  observe,
  activite,
  etat,
  transition,
  t,
  onOuvrir,
}: {
  slug: string;
  agent: AgentStatus;
  observe: ObservedState | undefined;
  activite: ActiviteView | undefined;
  etat: EtatLigne | null;
  transition: Transition | undefined;
  t: number;
  onOuvrir: () => void;
}) {
  const d = droiteLigne(agent, observe, etat);
  const classes = ["rk-flotte-ligne", etat && `rk-flotte-ligne--${etat}`, transition && `rk-flotte-ligne--${transition}`]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      data-agent={slug}
      data-etat-ligne={etat ?? undefined}
      data-transition={transition}
      onClick={onOuvrir}
      className={classes}
    >
      <span className="rk-flotte-id">
        <AgentAvatar slug={slug} taille={40} etat={etat === "attente" ? "attente" : d.arrete ? "arrete" : "actif"} />
        <span className="min-w-0">
          <span className="rk-flotte-nom-ligne">
            <span className="rk-flotte-nom uppercase">{agent.name}</span>
            <ChipEtatAgent agent={agent} className="rk-flotte-chip" />
          </span>
          <span className={`rk-flotte-role${etat === "attente" ? " rk-flotte-role--alerte" : ""}`}>
            {etat === "attente" ? (
              "Attend votre accord"
            ) : observe?.plan?.total != null ? (
              <Progression plan={observe.plan} compact />
            ) : (
              (agent.description ?? "")
            )}
          </span>
        </span>
      </span>
      <Sismographe activite={activite} etat={etat} t={t} />
      {/* ARRETE : l'etat prend la ligne de tete, et les jetons ne suivent que
          s'ils sont mesures - jamais un creux (point 7 du 12/09, ci-dessus).
          VIVANT : les jetons d'abord, "depuis" dessous, inchanges. */}
      {d.arrete ? (
        <span className="rk-flotte-cout rk-flotte-cout--arret">
          <b>{d.arret ? `arrêt ${formatClock(d.arret)}` : "arrêt"}</b>
          {d.jetons != null && <span>{formatTokens(d.jetons)}</span>}
        </span>
      ) : (
        <span className="rk-flotte-cout">
          <b>{d.jetons != null ? formatTokens(d.jetons) : <NonMesure quoi="Jetons" />}</b>
          <span>{d.depuis ? formatRelative(d.depuis).replace(/^il\s*y\s*a\s*/u, "") : "—"}</span>
        </span>
      )}
    </button>
  );
}

export function Flotte({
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
  // L'horloge de la barre et du ciel : le sismographe glisse avec elle.
  const { t } = useHeureMinute();
  const visible = useFenetreVisible();
  const reduit = useMouvementReduit();
  const anime = visible && !reduit;

  const etats = order.map((slug) => [slug, etatLigne(agents[slug], { demandes: (approvals[slug] ?? []).length, sabote: SABOTE })] as const);
  const cle = etats.map(([s, e]) => `${s}:${e}`).join("|");

  // LES TRANSITIONS, sur un changement d'etat REEL. Au premier rendu, rien ne
  // se debranche : tout etait deja dans cet etat. En effet de MISE EN PAGE,
  // pour que la classe soit posee avant la peinture.
  const precedents = useRef<Map<string, EtatLigne | null> | null>(null);
  const [transitions, setTransitions] = useState<Record<string, Transition>>({});
  const minuteries = useRef(new Set<number>());
  useEffect(() => {
    const m = minuteries.current;
    return () => m.forEach((id) => window.clearTimeout(id));
  }, []);
  useLayoutEffect(() => {
    const avant = precedents.current;
    precedents.current = new Map(etats);
    if (!avant || !anime) return;
    const nouvelles: Record<string, Transition> = {};
    for (const [slug, e] of etats) {
      const tr = transitionLigne(avant.get(slug) ?? null, e);
      if (tr) nouvelles[slug] = tr;
    }
    const slugs = Object.keys(nouvelles);
    if (!slugs.length) return;
    setTransitions((x) => ({ ...x, ...nouvelles }));
    const id = window.setTimeout(() => {
      minuteries.current.delete(id);
      setTransitions((x) => {
        const y = { ...x };
        slugs.forEach((s) => delete y[s]);
        return y;
      });
    }, DUREE_TRANSITION_MS);
    minuteries.current.add(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, anime]);

  return (
    <div data-flotte data-cache={visible ? undefined : ""} className="rk-flotte">
      <div className="rk-flotte-lignes">
        {etats.map(([slug, etat]) => {
          const a = agents[slug];
          if (!a) return null;
          return (
            <Ligne
              key={slug}
              slug={slug}
              agent={a}
              observe={observed[slug]}
              activite={activite[slug]}
              etat={etat}
              transition={transitions[slug]}
              t={t}
              onOuvrir={() => onOuvrirAgent(slug)}
            />
          );
        })}
      </div>
    </div>
  );
}

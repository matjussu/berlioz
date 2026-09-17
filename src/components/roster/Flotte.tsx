// LA FLOTTE - refonte V7, lot 1c.
//
// Zone 5 de la maquette (`berlioz-home.html` l.580-688 et l.909-962) : une
// ligne par agent, grille 260 / 1fr / 130 - qui il est (avatar, nom, role), ce
// qu'il fait (le sismographe, ou son etat s'il ne tourne pas), ce qu'il coute
// (jetons, depuis) ou le geste qui le reprend. Clic sur la ligne : le panneau de
// l'agent, comme le registre d'avant.
//
// CE QUI SE DIT vit dans lib/flotte.mjs, pur et teste : l'etat de ligne, le
// traceur, la colonne de droite, le geste, les transitions. L'etat d'un agent qui
// ne tourne pas et son heure viennent des helpers partages avec sa fiche
// (`statutAffiche`, `heureEtat`, etat-agent.mjs). Ce composant met en forme.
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
// TRANSITIONS D'ETAT (spec V7 §2) : un agent vivant qui se met en pause ou tombe
// en erreur voit son libelle d'etat se reveler en quatre crans ; un agent qui
// repart, son axe se redessiner. Portees par le changement d'etat REEL (le statut
// du moteur), jamais par un clic, et coupees sous mouvement reduit comme fenetre
// cachee. LA REVELATION REMPLACE LE « DEBRANCHEMENT » depuis le 15/09 : la prise
// et la ligne de silence qu'il animait ont quitte la ligne en pause. Equivalent
// propose et valide par Jarvis le 15/09 ; coupe franche en repli si Matteo le
// refuse a la recette.
//
// LA LIGNE EST UN CONTENEUR, PLUS UN BOUTON (15/09, ordre 2026-09-15-2106,
// sous-lot 3). Une ligne en pause porte son propre geste (« Reprendre »,
// « Relancer »), et un bouton dans un bouton est interdit. Le conteneur
// `[data-agent]` porte donc deux boutons FRERES : celui de l'identite, qui ouvre
// la fiche et dont la zone cliquable couvre toute la ligne (pseudo-element,
// index.css), et celui du geste, pose au-dessus. Portes gardees :
// `[data-surface="accueil"] button:has-text(nom)` (verify/portes.mjs) trouve le
// bouton de l'identite, qui porte le nom ; `[data-agent]`, `data-etat-ligne` et
// `data-transition` restent sur la ligne. Ce qui change pour les vecteurs, nomme
// dans la PR : la ligne n'est plus un BUTTON (verify/flotte.verif.mjs le lisait),
// et une ligne en pause n'a plus de `.rk-sismo-silence` ni de `.rk-sismo-prise`.
// Le geste ne porte PAS `data-action="reprendre"` : l'ecran d'etat de la fiche le
// porte deja, et l'accueil reste rendu sous le dock.
//
// ECARTS NOMMES A LA MAQUETTE :
//  - "continu" n'a pas de source et ne s'ecrit pas (lib/flotte.mjs) ;
//  - le role d'un agent reste son plan quand il en a un (Progression), comme
//    le registre d'avant ;
//  - le survol du geste d'une ligne en pause (filet et texte a l'encre), que la
//    maquette statique ne dessine pas.
//
// RETOUCHES D'ACCUEIL DU 12/09/2026 (ordre de Matteo, points 3, 6 et 7) :
//  - LA LEGENDE A ETE RETIREE (point 3), et reste retiree. C'etait aussi un
//    REPERE DE VECTEUR : la porte stable est `[data-flotte]`.
//  - Les points 6 (la ligne plate du silence d'un agent arrete) et 7 (la colonne
//    « arret » sans le creux des jetons) sont REMPLACES le 15/09 par la ligne en
//    pause, ci-dessous.
//
// RETRAITS DECIDES PAR MATTEO LE 15/09 EN VALIDANT LA MAQUETTE « agents arretes
// retenu » (D7), sur une ligne en pause :
//  - les traits des dix dernieres minutes, que la flotte gardait expres depuis le
//    11/09 (Vigie, arretee, perdait ses motifs a l'oracle de la capture 01) ;
//  - la ligne de silence et la prise ;
//  - la colonne « arret HH:MM » et les jetons ;
//  - l'attenuation du nom : il reste a l'encre, c'est l'avatar qui passe en gris.
// Aucun texte gris sur la ligne d'etat : ni derniere activite, ni jetons, ni
// « reveil au premier message ».
//
// RE-DISTINCTION PAUSE / ARRETE (ordre 2026-09-17-1700, sous-lot 2, recette du 17/09).
// Le 15/09 unifiait volontairement endormi et arrete en « En pause a HH:MM ». Matteo
// revient dessus : sur la FLOTTE (pas la fiche, states.tsx reste intouche), un agent
// endormi et un agent arrete se relisent d'un coup d'oeil, et l'heure quitte les deux.
// Endormi et arrete portent desormais un BADGE colle au nom (BadgeVeille) : barres orange
// « en pause » pour l'endormi, carre plein gris « arrete » pour l'arret. L'erreur, elle,
// est hors perimetre et garde « Erreur a HH:MM » dans la colonne du milieu (EtatErreur) :
// c'est le seul etat qui appelle encore `heureEtat` sur la flotte (les autres n'ont plus
// d'heure a montrer). Vecteur : verify/flotte.verif.mjs, checks 2 et 4.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ActiviteView, AgentStatus, ObservedState } from "@/lib/agentHost";
import { heureEtat } from "@/lib/etat-agent.mjs";
import { FENETRE_MIN, droiteLigne, etatLigne, porteLigne, traceur, traitsSismo, transitionLigne } from "@/lib/flotte.mjs";
import type { EtatLigne } from "@/lib/flotte.mjs";
import { etatAvatar } from "@/lib/etat-avatar.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { formatClock, formatRelative, formatTokens } from "@/lib/format";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { AgentAvatar } from "./AgentAvatar";
import { NonMesure } from "./NonMesure";
import { Progression } from "./Progression";
import { useHeureMinute } from "./Horloge";

const SABOTE = uiSabotaged("flotte-arret-muet");

/** Levier regle 9 (micro-fix avatar, 16/09) : un agent en pause dessine comme disponible. */
const SABOTE_AVATAR = uiSabotaged("avatar-pause-dessine-disponible");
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

/** Le sismographe d'une ligne VIVANTE. Une ligne en pause n'en a pas. */
function Sismographe({ activite, etat, t }: { activite: ActiviteView | undefined; etat: EtatLigne | null; t: number }) {
  const tr = traceur(etat);
  const traits = traitsSismo(activite, t);
  const recit =
    traits === null
      ? "activité non mesurée"
      : traits.length
        ? `${traits.length} appel(s) d'outil sur les ${FENETRE_MIN} dernières minutes`
        : `aucune activité mesurée sur les ${FENETRE_MIN} dernières minutes`;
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

/**
 * L'ETAT D'UN AGENT QUI NE TOURNE PAS, RE-DISTINGUE le 17/09 (ordre 2026-09-17-1700,
 * sous-lot 2) apres l'avoir unifie le 15/09. Matteo veut de nouveau lire d'un coup d'oeil
 * la difference entre un agent EN PAUSE (endormi, suspendu, se reveille au message) et un
 * agent ARRETE (stopped), et sans l'heure sur la flotte :
 *   - endormi -> badge « en pause » COLLE AU NOM (BadgeVeille), deux barres orange (le
 *     signe de la pause), pas de carre, pas d'heure ;
 *   - arrete  -> badge « arrete » colle au nom, carre plein gris, pas d'heure ;
 *   - erreur  -> INCHANGE (hors perimetre) : « Erreur a HH:MM » a la place du sismographe,
 *     carre plein orange, dans sa colonne. C'est le seul etat qui garde l'heure sur la
 *     flotte, donc le seul qui appelle encore `heureEtat` ICI. La fiche (states.tsx)
 *     appelle `heureEtat` de son cote, hors perimetre : on n'y touche pas.
 *
 * L'HEURE de l'erreur vient de `heureEtat` (etat-agent.mjs) : `stopped_at`, stampe par le
 * moteur a la sortie reelle du process. Sans instant mesure, le creux du systeme prend sa
 * place. Jamais l'heure du rendu.
 */
function EtatErreur({ agent, sante }: { agent: AgentStatus; sante: string | null }) {
  const h = heureEtat(agent, { sante });
  if (!h) return null;
  return (
    <span data-etat-pause="erreur" className="rk-flotte-etat rk-flotte-etat--erreur">
      <span aria-hidden className="rk-flotte-puce rk-flotte-puce--erreur" />
      <span>
        {h.prefixe} à{" "}
        {h.iso ? <span className="tabular-nums">{formatClock(h.iso)}</span> : <NonMesure quoi="Heure de l'erreur" />}
      </span>
    </span>
  );
}

/** Le badge d'un agent en pause ou arrete, pose CONTRE le nom (« colle plus pres du nom »,
 *  Matteo, 17/09). Deux barres orange pour « en pause », un carre plein gris pour « arrete ».
 *  Pas d'heure : sur la flotte, ces deux etats ne la portent plus. */
function BadgeVeille({ etat }: { etat: "endormi" | "arrete" }) {
  const endormi = etat === "endormi";
  return (
    <span data-etat-pause={etat} className={`rk-flotte-badge rk-flotte-badge--${etat}`}>
      {endormi ? (
        <span aria-hidden className="rk-flotte-pause-bars">
          <i />
          <i />
        </span>
      ) : (
        <span aria-hidden className="rk-flotte-puce rk-flotte-puce--arrete" />
      )}
      <span>{endormi ? "en pause" : "arrêté"}</span>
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
  onReprendre,
}: {
  slug: string;
  agent: AgentStatus;
  observe: ObservedState | undefined;
  activite: ActiviteView | undefined;
  etat: EtatLigne | null;
  transition: Transition | undefined;
  t: number;
  onOuvrir: () => void;
  onReprendre: () => void;
}) {
  const sante = observe?.health?.state ?? null;
  const d = droiteLigne(agent, observe, etat);
  const porte = porteLigne(etat);
  const erreur = etat === "erreur";
  const classes = ["rk-flotte-ligne", etat && `rk-flotte-ligne--${etat}`, transition && `rk-flotte-ligne--${transition}`]
    .filter(Boolean)
    .join(" ");
  return (
    <div data-agent={slug} data-etat-ligne={etat ?? undefined} data-transition={transition} className={classes}>
      <button type="button" onClick={onOuvrir} className="rk-flotte-id rk-flotte-ouvrir">
        <AgentAvatar slug={slug} taille={40} etat={etatAvatar(etat, { sabote: SABOTE_AVATAR })} />
        <span className="min-w-0">
          <span className="rk-flotte-nom-ligne">
            <span className="rk-flotte-nom uppercase">{agent.name}</span>
            {(etat === "endormi" || etat === "arrete") && <BadgeVeille etat={etat} />}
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
      </button>
      {etat === "erreur" ? (
        <EtatErreur agent={agent} sante={sante} />
      ) : d.pause ? (
        // Endormi / arrete : l'etat est dit CONTRE le nom (BadgeVeille) ; la colonne du
        // milieu reste vide (l'agent ne produit rien) mais garde sa cellule de grille.
        <span aria-hidden className="rk-flotte-milieu-veille" />
      ) : (
        <Sismographe activite={activite} etat={etat} t={t} />
      )}
      {/* EN PAUSE : le geste, et rien de mesure (retrait du 15/09, en tete).
          VIVANT : les jetons d'abord, "depuis" dessous, inchanges ; des jetons non
          mesures y gardent leur creux, parce qu'un blanc s'y lirait "zero". */}
      {porte ? (
        <span className="rk-flotte-cout rk-flotte-cout--porte">
          <button
            type="button"
            data-geste-ligne={erreur ? "relancer" : "reprendre"}
            aria-label={`${porte.verbe} ${agent.name}`}
            onClick={onReprendre}
            className={`rk-flotte-porte${porte.fort ? " rk-flotte-porte--forte" : ""}`}
          >
            {porte.verbe}
          </button>
        </span>
      ) : (
        <span className="rk-flotte-cout">
          <b>{d.jetons != null ? formatTokens(d.jetons) : <NonMesure quoi="Jetons" />}</b>
          <span>{d.depuis ? formatRelative(d.depuis).replace(/^il\s*y\s*a\s*/u, "") : "—"}</span>
        </span>
      )}
    </div>
  );
}

export function Flotte({
  order,
  agents,
  observed,
  activite,
  approvals,
  onOuvrirAgent,
  onReprendre,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  observed: Record<string, ObservedState>;
  activite: Record<string, ActiviteView>;
  approvals: Record<string, { approval_id: string }[]>;
  onOuvrirAgent: (slug: string) => void;
  /** Reprend ou relance un agent depuis sa ligne (agent.start, le verbe de sa fiche). */
  onReprendre: (slug: string) => void;
}) {
  // L'horloge de la barre et du ciel : le sismographe glisse avec elle.
  const { t } = useHeureMinute();
  const visible = useFenetreVisible();
  const reduit = useMouvementReduit();
  const anime = visible && !reduit;

  const etats = order.map(
    (slug) =>
      [
        slug,
        etatLigne(agents[slug], {
          demandes: (approvals[slug] ?? []).length,
          sabote: SABOTE,
          sante: observed[slug]?.health?.state ?? null,
        }),
      ] as const,
  );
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
              onReprendre={() => onReprendre(slug)}
            />
          );
        })}
      </div>
    </div>
  );
}

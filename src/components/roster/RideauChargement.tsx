// RIDEAU DE CHARGEMENT - refonte V7, lot 0b-2 (decision D6).
//
// La piste 05 de la maquette (berlioz-home.html l.720-754 et l.1477-1515) :
// fond d'encre, horloge geante en Archivo Black a l'ombre orange dure, quatre
// etapes CONNEXION / SYSTEME / AGENTS / PRET, puis l'horloge vole jusqu'a sa
// place et le rideau se leve en quatorze crans.
//
// CE QUI CHANGE PAR RAPPORT A LA MAQUETTE, ET POURQUOI.
//  - Les etapes sont franchies par des FAITS, jamais par sa minuterie de
//    4 x 750 ms. La derivation vit dans lib/rideau.mjs, pure et testee ; son
//    en-tete dit quel fait franchit quelle etape. Chaque chiffre de l'horloge
//    se fige quand son etape est franchie : un chiffre qui roule est une etape
//    qui attend.
//  - Si le moteur tombe avant PRET, le rideau ne dit jamais PRET : il se leve
//    sur l'ecran "moteur injoignable" de states.tsx, qui porte la raison du
//    moteur mot pour mot. Aucun ecran d'echec de plus : celui-la existe, il a
//    deja la carte a ombre dure, c'est lui.
//  - L'horloge vole vers la GRANDE HORLOGE DU CIEL de l'accueil (lot 1a), en
//    Archivo Black comme elle : l'atterrissage n'a plus de changement de fonte,
//    et le rideau prend l'ombre de sa cible a l'echelle d'arrivee. Quand
//    l'accueil n'est pas a l'ecran (premier lancement, sans agent), la cible est
//    l'horloge de la barre haute, en Space Mono : la fonte change alors a
//    l'atterrissage, par une coupe franche.
//  - Les chiffres qui roulent, le deux-points qui clignote et le vol s'arretent
//    sous `prefers-reduced-motion` ET quand la fenetre est cachee
//    (`visibilitychange`) : invariant de fluidite de la spec (§2), que la
//    maquette ne tenait que sur une partie de ses animations.
//
// LES DUREES QUI RESTENT sont celles de la PRESENTATION d'une issue deja
// acquise, jamais celles d'une etape : la pause sur PRET (380 ms, maquette
// l.1499), le vol (750 ms + 30 ms de marge, l.1512), la levee (700 ms, l.723).
// PRET est peint quand il est vrai ; la pause le laisse lire.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  etatRideau,
  ATTENTE_QUOTA_MS,
  ETAPES,
  PAS_MINUTERIE_MAQUETTE_MS,
  type CleEtape,
  type EtatRideau,
  type JalonsRideau,
} from "@/lib/rideau.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { maintenant } from "@/lib/horloge";
import { useFenetreVisible } from "@/hooks/useFenetreVisible";
import { useMouvementReduit } from "@/hooks/useMouvementReduit";
import { useHeureMinute } from "./Horloge";

/** Pause sur PRET avant la sortie : le temps de LIRE une issue acquise. */
const PAUSE_PRET_MS = 380;
/** Vol de l'horloge : transition CSS de 750 ms, plus une marge de 30 ms. */
const DUREE_VOL_MS = 780;
/** Levee du voile sur un echec : .7 s en quatorze crans. */
const DUREE_LEVEE_MS = 700;
/** Cadence des chiffres qui roulent (maquette l.1491). */
const CADENCE_ROULEMENT_MS = 55;
/** La place de l'horloge dans l'application : la grande horloge du ciel de
 *  l'accueil (lot 1a). Elle doit etre A L'ECRAN, sinon le rideau coupe.
 *
 *  IL Y AVAIT UN REPLI, ET IL A ETE RETIRE LE 12/09 (finitions d'accueil, point
 *  1, decision de Matteo). La seconde place etait l'horloge de la barre haute,
 *  qui a ete supprimee : le repli designait un noeud qui n'existe plus.
 *
 *  CE QUE CELA CHANGE, ET QU'IL FAUT LIRE ICI PLUTOT QUE DE LE DECOUVRIR : le
 *  ciel n'existe que sur l'onglet Accueil ET seulement s'il y a au moins un
 *  agent. Au PREMIER LANCEMENT, il n'y en a aucun - c'est `FirstLaunch` qui est
 *  a l'ecran. Le rideau n'a donc plus aucune cible a ce moment-la, et il COUPE
 *  au lieu de voler. Ce n'est pas un defaut : c'est le comportement decide, et
 *  `verify/rideau.verif.mjs` (R1) l'asserte desormais en propre, pour qu'il ne
 *  devienne pas un comportement que plus personne ne garde. */
const CIBLES_HORLOGE = ['[data-surface="tableau-de-bord"] [data-horloge-ciel]'];

/** Lu une fois, comme tous les leviers (uiSabotage.ts). */
const SABOTE = uiSabotaged("rideau-moteur-muet");

/** Ce qu'un lecteur d'ecran entend pendant l'attente, etape par etape. */
const PHRASES: Record<CleEtape, string> = {
  connexion: "connexion au moteur",
  systeme: "attente du système",
  agents: "chargement des agents",
  pret: "attente de la première mesure du quota",
};

type Phase = "affiche" | "vol" | "levee" | "parti";

/** La cible du vol est-elle REELLEMENT a l'ecran ? A l'etroit, la barre haute
 *  peut pousser son horloge hors du cadre, ou sous une cellule qui coupe : voler
 *  vers un point invisible serait un mouvement sans information. On demande au
 *  navigateur ce qui est peint au centre de la cible. Le rideau ne compte pas :
 *  il ne prend aucun clic (`pointer-events: none`), il n'est donc touche par
 *  aucun point. */
function aLEcran(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const au = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!au && (au === el || el.contains(au));
}


export function RideauChargement({ jalons }: { jalons: JalonsRideau }) {
  // UNE EMPREINTE PAR MONTAGE. Le rideau doit vivre d'un seul tenant de
  // l'ouverture a sa sortie : demonte puis remonte au passage a "ready", il
  // rejouerait sa sequence depuis zero. verify/rideau.verif.mjs exige que cette
  // empreinte ne change jamais pendant une ouverture.
  const [montage] = useState(() => Math.random().toString(36).slice(2, 10));
  const reduit = useMouvementReduit();
  const visible = useFenetreVisible();
  const reduitRef = useRef(reduit);
  reduitRef.current = reduit;
  const { hh, mm } = useHeureMinute();

  const [delaiQuotaEchu, setDelaiQuotaEchu] = useState(false);
  const [pasMinuterie, setPasMinuterie] = useState(0);
  const calcule = etatRideau(jalons, { delaiQuotaEchu, pasMinuterie }, { sabote: SABOTE });

  // L'ISSUE SE FIGE. Une fois PRET ou l'echec atteint, le rideau raconte CE
  // demarrage jusqu'a sa sortie : un fait qui arrive ensuite (une chute pendant
  // le vol, un quota tardif) n'est plus son affaire, c'est celle de la fenetre.
  const [figee, setFigee] = useState<EtatRideau | null>(null);
  const etat = figee ?? calcule;
  useEffect(() => {
    if (!figee && calcule.issue !== "attente") setFigee(calcule);
  }, [figee, calcule]);

  // LE DELAI DECLARE DU QUOTA (ATTENTE_QUOTA_MS, justifie dans lib/rideau.mjs).
  // Arme des que l'inventaire est la sans verdict, desarme des qu'il arrive.
  useEffect(() => {
    if (SABOTE || figee || !jalons.inventaire || jalons.quota || delaiQuotaEchu) return;
    const id = window.setTimeout(() => setDelaiQuotaEchu(true), ATTENTE_QUOTA_MS);
    return () => window.clearTimeout(id);
  }, [figee, jalons.inventaire, jalons.quota, delaiQuotaEchu]);

  // LEVIER SEULEMENT : la minuterie de la maquette prend la place des faits.
  // Elle nourrit le MEME module et le MEME rendu que le chemin de production -
  // un levier qui aurait son propre rendu n'en casserait aucun.
  useEffect(() => {
    if (!SABOTE || figee) return;
    const id = window.setInterval(
      () => setPasMinuterie((p) => Math.min(p + 1, ETAPES.length)),
      PAS_MINUTERIE_MAQUETTE_MS,
    );
    return () => window.clearInterval(id);
  }, [figee]);

  // LES CHIFFRES QUI ROULENT. Uniquement quand quelqu'un peut les voir, et
  // tant que l'issue n'est pas figee.
  const roule = !reduit && visible && !figee;
  const [tirage, setTirage] = useState<string[]>(() => ["0", "0", "0", "0"]);
  useEffect(() => {
    if (!roule) return;
    const id = window.setInterval(
      () => setTirage([0, 1, 2, 3].map(() => String(Math.floor(Math.random() * 10)))),
      CADENCE_ROULEMENT_MS,
    );
    return () => window.clearInterval(id);
  }, [roule]);

  // LA SORTIE.
  const [phase, setPhase] = useState<Phase>("affiche");
  const [heureVol, setHeureVol] = useState<[string, string] | null>(null);
  const horlogeRef = useRef<HTMLDivElement>(null);
  const cibleRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!figee) return;
    const minuteries: number[] = [];
    const apres = (ms: number, fn: () => void) => {
      minuteries.push(window.setTimeout(fn, ms));
    };
    // COUPE FRANCHE quand personne ne verrait le mouvement : mouvement reduit
    // ou fenetre cachee. Relu au moment d'agir, pas au moment de l'issue.
    const couper = () => reduitRef.current || document.visibilityState === "hidden";
    const rendreLaCible = () => {
      if (cibleRef.current) cibleRef.current.style.visibility = "";
      cibleRef.current = null;
    };
    if (figee.issue === "echec") {
      // Aucune pause sur un echec : c'est la raison du moteur qui compte, et
      // elle est sous le voile, sur la carte "moteur injoignable".
      if (couper()) setPhase("parti");
      else {
        setPhase("levee");
        apres(DUREE_LEVEE_MS, () => setPhase("parti"));
      }
    } else {
      apres(PAUSE_PRET_MS, () => {
        // La premiere cible A L'ECRAN : la grande horloge du ciel si l'accueil
        // est la, sinon celle de la barre haute.
        const cible =
          CIBLES_HORLOGE.map((s) => document.querySelector<HTMLElement>(s)).find(
            (el): el is HTMLElement => !!el && aLEcran(el),
          ) ?? null;
        // La MEME heure a l'octet : c'est la cible qui la donne, pas une
        // seconde horloge qui pourrait avoir tourne d'une minute entre-temps.
        const [h, m] = (cible?.textContent ?? "").trim().split(":");
        if (couper() || !cible || !h || !m) {
          setPhase("parti");
          return;
        }
        cibleRef.current = cible;
        setHeureVol([h, m]);
        setPhase("vol");
        apres(DUREE_VOL_MS, () => {
          rendreLaCible();
          setPhase("parti");
        });
      });
    }
    return () => {
      minuteries.forEach((id) => window.clearTimeout(id));
      rendreLaCible();
    };
  }, [figee]);

  // LE VOL. Mesure quand l'horloge porte deja le texte de sa cible, puis
  // applique translation et echelle a la frame suivante, pour que la
  // transition parte bien de la position de depart (maquette l.1504-1511).
  useLayoutEffect(() => {
    if (phase !== "vol") return;
    const el = horlogeRef.current;
    const cible = cibleRef.current;
    if (!el || !cible) return;
    const de = el.getBoundingClientRect();
    const vers = cible.getBoundingClientRect();
    const echelle =
      parseFloat(getComputedStyle(cible).fontSize) / parseFloat(getComputedStyle(el).fontSize);
    if (!Number.isFinite(echelle) || echelle <= 0) return;
    el.style.setProperty("--rk-rideau-vol-couleur", getComputedStyle(cible).color);
    // L'OMBRE DE LA CIBLE, a son echelle d'arrivee (maquette l.1510) :
    // l'horloge atterrit avec l'ombre de celle qu'elle remplace, sans saut.
    const ombre = getComputedStyle(cible).textShadow;
    el.style.setProperty(
      "--rk-rideau-vol-ombre",
      ombre && ombre !== "none"
        ? ombre.replace(/-?\d+(\.\d+)?px/g, (v) => `${(parseFloat(v) / echelle).toFixed(2)}px`)
        : "0 0 0 transparent",
    );
    // La cible est cachee le temps du vol, sinon deux horloges se croiseraient.
    // Elle est rendue a l'atterrissage, ou au demontage (`rendreLaCible`).
    cible.style.visibility = "hidden";
    const raf = requestAnimationFrame(() => {
      el.style.transform = `translate(${vers.left - de.left}px, ${vers.top - de.top}px) scale(${echelle})`;
    });
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  if (phase === "parti") return null;

  const enCours = etat.etapes.find((e) => e.statut === "en-cours");
  const phrase =
    etat.issue === "pret"
      ? etat.pretParDelai
        ? "Berlioz est prêt. Le quota n'est pas encore mesuré."
        : "Berlioz est prêt."
      : etat.issue === "echec"
        ? "Le moteur n'a pas démarré."
        : `Démarrage de Berlioz : ${enCours ? PHRASES[enCours.cle] : ""}.`;
  const date = new Date(maintenant()).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  });
  const cibles = [hh[0], hh[1], mm[0], mm[1]];
  // Chaque chiffre se fige quand SON etape est franchie. Sans mouvement
  // (reglage du poste, fenetre cachee, issue figee), un chiffre en attente
  // affiche la vraie heure en pale : l'heure reste lisible, la paleur garde
  // le sens.
  const chiffre = (i: number) => {
    const regle = etat.etapes[i].statut === "franchie";
    return (
      <span className="d" data-regle={regle ? "oui" : "non"}>
        {regle || !roule ? cibles[i] : tirage[i]}
      </span>
    );
  };

  return (
    <div
      data-surface="rideau"
      data-montage={montage}
      data-issue={etat.issue}
      data-phase={phase}
      data-pret-par-delai={etat.pretParDelai ? "" : undefined}
      data-cache={visible ? undefined : ""}
      className="rk-rideau"
    >
      <p role="status" className="sr-only">
        {phrase}
      </p>
      <div aria-hidden="true">
        <div className="rk-rideau-voile" />
        <div className="rk-rideau-marque">
          <i />
          BERLIOZ
        </div>
        <div className="rk-rideau-date">{date}</div>
        <div className="rk-rideau-cadran">
          <div
            ref={horlogeRef}
            className={`rk-rideau-horloge rk-ombre-texte-dure${phase === "vol" ? " vol" : ""}`}
          >
            {phase === "vol" && heureVol ? (
              <>
                {heureVol[0]}
                <span className="c">:</span>
                {heureVol[1]}
              </>
            ) : (
              <>
                {chiffre(0)}
                {chiffre(1)}
                <span className="c">:</span>
                {chiffre(2)}
                {chiffre(3)}
              </>
            )}
          </div>
        </div>
        <div className="rk-rideau-etapes">
          {etat.etapes.map((e) => (
            <span key={e.cle} data-etape={e.cle} data-statut={e.statut}>
              <i />
              {e.libelle}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

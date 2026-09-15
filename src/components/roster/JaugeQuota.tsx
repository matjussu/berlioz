// QUOTA D'ABONNEMENT, en barre haute. Deux jauges : Quota 5 h et Quota semaine.
//
// GLOBAL, jamais par agent : c'est le quota du compte, partage. Deux agents
// affichant "68 %" chacun feraient croire a deux consommations distinctes.
//
// SOURCE UNIQUE (06/09) : l'endpoint usage OAuth, mesure en PULL par le moteur
// (usage-oauth.mjs). L'ecran ne calcule plus RIEN - il n'y a plus de selection
// "plus contraignante" ni d'amorcage a interpreter : le moteur envoie deux
// retenues a libelles fixes, l'ecran les peint. La jauge Semaine montre
// weekly_all (tous modeles) ; la limite PAR MODELE (weekly_scoped) se lit au
// SURVOL, elle ne s'impose plus a l'affichage (decision Matteo 06/09, qui revient
// sur la regle "plus contraignante" du 26/07).
//
// QUATRE ETATS, et aucun ne peut passer pour un autre :
//   mesure       la jauge porte un remplissage ET un %.
//   perime       >5 min sans mesure fraiche : on cesse de promettre le chiffre
//                en clair, on ne jette ni la valeur ni son heure, on n'invente
//                pas 0.
//   sans-objet   auth refusee de facon persistante (cle API, Bedrock, Vertex).
//   non-mesure   le moteur n'a pas encore mesure. JAMAIS une jauge a 0 % - une
//                jauge vide se lit "rien n'est consomme".
//
// ------------------------------------------------------------------------
// LA HACHURE PORTE MAINTENANT DEUX SENS, ET C'EST UN ARBITRAGE, PAS UN OUBLI.
//
// V7 remplit sa jauge de quota avec la hachure (`berlioz-home.html` :
// `.quota-bar i{background-image:var(--hatch)}`, design system 2.2 : "les
// hachures servent de gris : jauges de quota, vignette album, zones neutres").
// L'application, elle, avait reserve la hachure au NON MESURE, et l'ecrivait
// ainsi : "une TEXTURE hachuree qu'aucune valeur reelle ne porte jamais"
// (NonMesure.tsx, `.rk-nm-creux`). Les deux ne peuvent pas tenir ensemble : si
// la jauge mesuree est hachuree, la hachure cesse a elle seule de dire "non
// mesure".
//
// Ce qui porte la distinction ici n'est donc plus la texture mais la FORME, et
// elle est franche : une jauge MESUREE est une barre encadree avec un NIVEAU
// (une part hachuree, une part vide) et un pourcentage a cote ; un NON MESURE
// est le creux du systeme (`NonMesure`), une puce etroite sans niveau et sans
// chiffre, dont le `title` et le `aria-label` disent "non mesure" en toutes
// lettres. Les deux ne se ressemblent qu'a 100 % de consommation, et a 100 %
// le chiffre est la, lui, alors que le creux n'en porte jamais.
//
// Ecart nomme (D7 : un geste ou une garantie qui bouge est une decision, pas un
// oubli) : la phrase "aucune valeur reelle ne porte cette texture" n'est plus
// vraie depuis ce lot, et NonMesure.tsx le dit desormais a sa place. A
// re-arbitrer avec Matteo si la recette montre une confusion reelle a l'ecran ;
// l'alternative etudiee - remplir en `--rk-hachure-orange` - a ete ECARTEE sur
// mesure : l'orange sur le papier donne 2,85:1 (mesure du 10/09, lot 0a),
// au-dessous du seuil de 3:1 que WCAG 1.4.11 demande a un element graphique
// porteur d'information, et un niveau de jauge EST l'information.
// ------------------------------------------------------------------------

import type { QuotaView } from "@/lib/agentHost";
import { formatClock, formatHeureReset } from "@/lib/format";
import { uiSabotaged } from "@/lib/uiSabotage";
import { NonMesure } from "./NonMesure";

/**
 * LES LIBELLES DE LA BARRE VIENNENT DE LA MAQUETTE, PAS DU MOTEUR - et c'est un
 * ecart nomme (D7).
 *
 * Le moteur nomme ses deux retenues "Quota 5 h" et "Quota semaine"
 * (usage-oauth.mjs, liste blanche) ; V7, dans son header, ecrit "5H" et
 * "Semaine" (`berlioz-home.html`, `.quota .lbl`). Les deux ne sont pas en
 * desaccord : le moteur nomme un SLOT, la barre affiche une COLONNE, et le mot
 * "Quota" repete deux fois cote a cote dans une barre qui n'a que ca de chiffre
 * est le "label redondant" que le design system interdit (section 1.3).
 *
 * Ce n'est pas une coquetterie : mesure du 2026-09-11, deux jauges portant les
 * libelles longs reclament 453 px alors que la barre n'en laisse que 438 a 1440.
 * Le "%" de la jauge Semaine etait TRANCHE - vu sur la capture
 * 18-donnees-mesurees, pas sur une assertion. Les libelles de la maquette
 * ramenent le besoin a ~355 px, soit 83 px de marge.
 *
 * RIEN N'EST PERDU : le libelle du moteur est repris MOT POUR MOT en tete de
 * l'infobulle de chaque jauge, avec l'heure de mesure et la reinitialisation.
 *
 * Les deux tables sont derivees du champ STRUCTURE `horizon`, jamais d'une
 * troncature du libelle affiche : couper "Quota semaine" a la ficelle rendrait
 * "Quota sem…", et le jour ou le moteur renomme ses slots, une chaine coupee au
 * hasard. `horizon` est un enum ferme de deux valeurs (QuotaView), donc ces
 * `Record` forcent tsc a les couvrir toutes les deux.
 */
type Horizon = QuotaView["retenues"][number]["horizon"];
/** Forme de barre, celle de la maquette V7. */
const LIBELLE: Record<Horizon, string> = {
  "cinq-heures": "5 H",
  "sept-jours": "Semaine",
};
/** Forme compacte, quand meme "Semaine" ne tient plus. */
const COURT: Record<Horizon, string> = {
  "cinq-heures": "5 H",
  "sept-jours": "Sem",
};

export function JaugeQuota({ quota }: { quota: QuotaView | null }) {
  // FALSIFICATION (regle 9) - `barre-jauges-jamais-compactes`. La forme compacte
  // est ce qui fait tenir la barre haute a 1024 : sous ce levier elle est
  // desactivee, les jauges gardent leur forme pleine quelle que soit la place,
  // et le vecteur verify/barre-haute.verif.mjs doit alors ROUGIR sur le debord
  // ET sur le libelle "Quota semaine" coupe. Sans levier, aucun effet : la cle
  // n'existe pas en production.
  //
  // Le levier est lu ICI et applique en retirant les classes de repli, plutot
  // que de brancher un `if` autour du rendu : un levier qui aurait sa propre
  // branche de JSX ne casserait pas le chemin de production, il en emprunterait
  // un autre - et le vert obtenu ensuite ne dirait rien du premier.
  const jamaisCompact = uiSabotaged("barre-jauges-jamais-compactes");
  /** Classes qui n'existent QUE dans la forme compacte. Vides sous levier. */
  const siLarge = (c: string) => (jamaisCompact ? "" : c);
  /** Classes qui CACHENT quelque chose en compact. Sans effet sous levier. */
  const cacheSiEtroit = (c: string) => (jamaisCompact ? "" : c);
  // `null` = le moteur n'a pas encore repondu. C'est encore autre chose que son
  // etat "non-mesure", et ca ne dure que le temps du premier appel.
  if (!quota || quota.etat === "non-mesure") {
    return (
      <div className="flex items-center gap-2.5">
        <span className="rk-libelle-fin">Quota</span>
        <NonMesure quoi="Quota d'abonnement" />
      </div>
    );
  }

  if (quota.etat === "sans-objet") {
    return (
      <div className="flex items-center gap-2.5" title={quota.raison ?? undefined}>
        <span className="rk-libelle-fin">Quota</span>
        <span className="rk-libelle-fin text-rk-ghost">sans objet</span>
      </div>
    );
  }

  return (
    // `data-jauges` : la prise qui permet de mesurer la largeur NATURELLE des
    // deux jauges reunies. Ce conteneur n'est pas extensible (la cellule de la
    // barre l'est, lui non), donc sa largeur EST celle de son contenu - c'est
    // la seule facon de savoir s'il reste de la marge, puisqu'une cellule
    // `flex-1` rend toujours `scrollWidth === clientWidth` tant que ca tient.
    <div data-jauges className="flex items-stretch">
      {quota.retenues.map((f) => {
        // PERIME (>5 min) ou valeur absente (le kind manquait dans la reponse) :
        // le creux, jamais un %. Le libelle court reste a cote - la jauge
        // existe, son remplissage n'est pas affichable en l'etat.
        if (quota.perime || f.utilisation == null) {
          return (
            <div
              key={f.horizon}
              className="flex flex-none items-center gap-2 border-l border-rk-line px-3 first:border-l-0"
            >
              <span className="rk-libelle-fin flex-none whitespace-nowrap">
                <span className={siLarge("hidden @[400px]:inline")}>{LIBELLE[f.horizon]}</span>
                <span className={cacheSiEtroit("@[400px]:hidden") || "hidden"}>
                  {COURT[f.horizon]}
                </span>
              </span>
              <NonMesure
                quoi={
                  quota.perime
                    ? `${f.libelle} (mesure trop ancienne, reçue à ${formatClock(f.mesure_a)})`
                    : f.libelle
                }
              />
            </div>
          );
        }

        // SURVOL : heure de la mesure + limite par modele (weekly_scoped) si le
        // moteur l'a donnee. C'est la seule chose que le pourcentage laisse
        // ouverte, et la limite par modele n'a plus sa place a l'affichage.
        const sc = f.scoped;
        const pct = Math.min(100, Math.max(0, f.utilisation));
        const titre =
          `${f.libelle} : ${Math.round(pct)} %. Mesuré à ${formatClock(f.mesure_a)}. ` +
          `Réinitialisation ${formatHeureReset(f.reinitialise_a)}.` +
          (sc && sc.utilisation != null
            ? ` Limite ${sc.modele ?? "par modèle"} : ${Math.round(sc.utilisation)} %` +
              (sc.reinitialise_a ? ` (reset ${formatHeureReset(sc.reinitialise_a)})` : "")
            : "");

        return (
          // CHAQUE JAUGE EST UNE CELLULE, avec son filet a gauche. C'est la
          // maquette (`.quota{border-left:1px solid var(--line)}`) et c'est ce
          // qui fait tenir la forme compacte : reduite au libelle court et au
          // chiffre, une jauge sans cadre flotterait au milieu de la barre.
          <div
            key={f.horizon}
            data-jauge={f.horizon}
            className="flex flex-none items-center gap-2.5 border-l border-rk-line px-3 first:border-l-0"
            title={titre}
          >
            <span className="rk-libelle-fin flex-none whitespace-nowrap">
              {/* CARRE COMPACT (spec lot 0, "a 1024 : jauges en carre compact,
                  pourcentage seul"). Sous 400 px de cellule, le libelle passe a
                  sa forme courte et la barre disparait : il ne reste que la
                  donnee. C'est ce qui ferme le "Quota semaine" coupe mesure le
                  10/09 - un libelle raccourci se lit, un libelle tronque non.

                  LES DEUX SEUILS SE DEDUISENT DE CE QU'ILS OUVRENT (15/09, ordre
                  2026-09-15-2106). Un seuil de conteneur doit valoir AU MOINS la
                  largeur que requiert la forme qu'il ouvre, plus la marge de 24 px
                  que tient verify:barre : entre le seuil et cette largeur, la
                  cellule rendrait une forme qu'elle ne peut pas porter. Ils
                  valaient 380 et 560 (ce commentaire disait 300, deja faux). Mesure
                  du 15/09 par sonde de balayage, de 1024 a 2560 par pas de 8 : la
                  forme pleine requiert 366 px, la forme avec l'heure 582 px. Sur la
                  base 974de4f, 1496 et 1504 de large ECRETAIENT la cellule (16 et
                  8 px) et cinq autres largeurs passaient sous 24 px de marge ; le
                  retrait du total du compte d'agents (meme ordre) avait fait glisser
                  la plage ecretee vers 1464-1480. Seuils portes a 400 (366 + 24) et
                  610 (582 + 24), arrondis a la dizaine. Un pourcentage a trois
                  chiffres ajoute un chiffre par jauge (estime a 7 px en chasse fixe,
                  NON mesure) : a 100 % sur les deux jauges, la marge tomberait vers
                  20 px, sans ecreter. Le balayage vit desormais dans verify:barre. */}
              <span className={siLarge("hidden @[400px]:inline")}>{LIBELLE[f.horizon]}</span>
              <span className={cacheSiEtroit("@[400px]:hidden") || "hidden"}>
                {COURT[f.horizon]}
              </span>
            </span>
            {/* LA JAUGE EST L'IMAGE DU POURCENTAGE, LE POURCENTAGE EST LA
                DONNEE. Quand la place manque, c'est donc l'image qui part - et
                elle part ENTIERE. Coupee au pixel, une barre ment de la meme
                facon qu'un chiffre tronque : un remplissage ampute se lit comme
                une consommation plus basse.

                Le remplissage est pose en `transform: scaleX()` sur une couche
                qui occupe tout le cadre, exactement comme la maquette
                (`.quota-bar i{position:absolute;inset:0;transform-origin:left}`).
                Une LARGEUR en pourcentage redessinerait la hachure a chaque
                valeur - les traits changeraient d'espacement apparent ; une
                echelle la COUPE, et les traits gardent leur pas. */}
            <span
              aria-hidden="true"
              className={`relative h-[10px] w-[74px] flex-none overflow-hidden border border-rk-rule bg-rk-bg ${siLarge(
                "hidden @[400px]:block",
              )}`}
            >
              <span
                className="absolute inset-0 origin-left"
                style={{
                  backgroundImage: "var(--rk-hachure)",
                  transform: `scaleX(${pct / 100})`,
                }}
              />
            </span>
            <span
              data-quota-pct={f.horizon}
              data-chiffre={`quota-${f.horizon}`}
              className="flex-none text-[12px] font-bold text-rk-bright tabular-nums"
            >
              {Math.round(pct)} %
            </span>
            {/* L'HEURE DE REINITIALISATION, a cote du %. "reset 20h10" aujourd'hui,
                "reset mar. 08h00" un autre jour. En encre pale : valeur passive.
                Elle part la premiere quand la place manque : elle est deja dans
                l'infobulle ci-dessus, mot pour mot. */}
            <span
              className={`rk-libelle-fin flex-none whitespace-nowrap text-rk-ghost tabular-nums ${siLarge(
                "hidden @[610px]:inline",
              )}`}
            >
              reset {formatHeureReset(f.reinitialise_a)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

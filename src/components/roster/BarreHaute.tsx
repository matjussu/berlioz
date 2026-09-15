// BARRE HAUTE V7 - la marque, les cinq onglets, le theme, le quota, la flotte,
// l'heure.
//
// C'est la seule navigation de premier rang. Les planches de juillet en
// montraient deux onglets ; l'arbitrage du 25/07 en posait quatre ; V7 en pose
// CINQ (design system 5.1) - GRAPHE prend sa place a cote d'ACCUEIL, PLANNING,
// PROJETS et REGLAGES. L'onglet existait deja dans l'application depuis le
// 08/09 : ce lot lui donne sa forme, pas son existence.
//
// LES PORTES NE BOUGENT PAS, ET C'EST LA GARANTIE DE CE LOT.
// `data-surface="barre-haute"` reste la prise "l'application est montee et le
// moteur a repondu" ; les libelles FRANCAIS des onglets restent des selecteurs
// (`button:text-is('Réglages')` dans verify/portes.mjs), donc ils sont ecrits
// tels quels dans le JSX et mis en capitales par le CSS - `text-transform` ne
// touche pas au `textContent`, c'est ce qui permet aux deux de coexister ;
// `data-action="basculer-theme"` reste sur l'interrupteur.
//
// LA HAUTEUR PASSE DE 52 A 72 PX (design system 5.1, "Header (72px)"). Ce n'est
// pas du confort : la plaque de la marque fait 40 px, et sous 72 px elle
// touchait les deux filets. D1 - quand V7 et juillet se contredisent sur le
// visuel, V7 tranche.
//
// L'ORDRE DE SACRIFICE, DECLARE. L'invariant de fenetre demande que chaque
// surface dise ce qui se comprime et ce qui disparait en premier. Ici, de la
// premiere perte a la derniere :
//   1. l'heure de reinitialisation du quota  (cellule < 610 px) - deja dans l'infobulle
//   2. les barres de jauge et les libelles longs (cellule < 400 px) - le carre compact
//   (seuils portes le 15/09 depuis 560 et 380 - cette liste disait 300 - a la
//   largeur que requiert la forme ouverte plus 24 px ; mesure dans JaugeQuota.tsx)
//   3. le calage des onglets, 22 px -> 12 px  (fenetre < 1280 px)
//   4. le logotype BERLIOZ, la plaque reste   (fenetre < 1180 px)
//   5. le libelle du theme, le carre reste    (fenetre < 1200 px)
// Ce qui ne part JAMAIS : les cinq onglets, les deux pourcentages, le compte
// d'agents. Mesure du debord aux trois largeurs, et temoin qui sait rougir :
// verify/barre-haute.verif.mjs (`pnpm verify:barre`).
//
// CETTE LISTE DISAIT "et l'heure" JUSQU'AU 12/09. L'horloge a ete retiree de la
// barre (finitions d'accueil, point 1, decision de Matteo) : la phrase est
// corrigee ici plutot que laissee derriere, parce qu'une promesse fausse dans un
// en-tete ne plante jamais - elle attend d'etre citee. Ce que le retrait coute
// est ecrit au point de suppression, plus bas, et au BACKLOG.

import type { QuotaView } from "@/lib/agentHost";
import { JaugeQuota } from "./JaugeQuota";
import { InterrupteurTheme } from "./InterrupteurTheme";
import { MarqueBerlioz } from "./MarqueBerlioz";

export type Onglet = "accueil" | "planning" | "graphe" | "projets" | "reglages";

const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: "accueil", libelle: "Accueil" },
  { id: "planning", libelle: "Planning" },
  { id: "graphe", libelle: "Graphe" },
  { id: "projets", libelle: "Projets" },
  { id: "reglages", libelle: "Réglages" },
];

export function BarreHaute({
  onglet,
  decisions,
  agentsActifs,
  agentsTotal,
  quota,
  onOnglet,
}: {
  onglet: Onglet;
  /** Nombre de decisions en attente. Zero est une MESURE : la file est vide. */
  decisions: number;
  /** Agents dont le processus tourne (ni arrete, ni tombe). Zero est une mesure. */
  agentsActifs: number;
  agentsTotal: number;
  quota: QuotaView | null;
  onOnglet: (o: Onglet) => void;
}) {
  return (
    // `data-surface="barre-haute"` est la prise de verification "l'application
    // est montee et le moteur a repondu" : elle ne se rend que lorsque le
    // moteur a repondu et qu'au moins un agent existe. Quinze vecteurs en
    // dependent.
    <header
      data-surface="barre-haute"
      className="flex h-[72px] flex-none items-stretch overflow-hidden border-b border-rk-rule bg-rk-header"
    >
      {/* LA MARQUE, composant unique (MarqueBerlioz). Filet a droite : la
          maquette separe la marque de la navigation, parce que ce n'est pas un
          onglet et qu'un logo cliquable au bout d'une rangee d'onglets se
          clique par erreur. */}
      <div className="flex flex-none items-center border-r border-rk-line px-4 min-[1180px]:px-6">
        <MarqueBerlioz taille={40} logotype="auto" />
      </div>

      <nav className="flex flex-none items-stretch" aria-label="Navigation principale">
        {ONGLETS.map((o) => {
          const actif = o.id === onglet;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onOnglet(o.id)}
              aria-current={actif ? "page" : undefined}
              className={[
                "flex items-center gap-2 border-r border-rk-line px-3 text-[11px] font-bold tracking-[0.14em] uppercase transition-colors duration-100 min-[1280px]:px-[22px]",
                // ONGLET ACTIF : PLEIN D'ENCRE (design system 5.1). Pas un
                // filet plus epais, pas une teinte : un renversement complet.
                // C'est ce qui se lit du coin de l'oeil, et c'est le seul
                // plein d'encre de cette barre.
                actif
                  ? "bg-rk-act text-rk-act-fg"
                  : "text-rk-dim hover:bg-rk-sel hover:text-rk-bright",
              ].join(" ")}
            >
              {o.libelle}
              {/* Le compteur n'apparait QUE s'il y a quelque chose a decider.
                  Un "0" en orange permanent finirait par ne plus rien dire, et
                  un badge gris dirait "il n'y a rien" avec l'insistance de
                  quelque chose qui compte. Encre sur orange : papier sur orange
                  donne 2,85:1 (mesure du 10/09), l'encre 5,37:1. */}
              {o.id === "accueil" && decisions > 0 && (
                <span className="bg-rk-accent px-1.5 py-px text-[10px] leading-[1.4] font-bold text-rk-accent-fg">
                  {decisions}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* QUOTA : indicateur GLOBAL, a sa place en barre haute comme dans la
          maquette. Il descend de la colonne laterale, ou il faisait croire a
          une valeur par agent.

          `min-w-0` : SANS LUI, RIEN NE CEDE. Un enfant de flexbox refuse par
          defaut de descendre sous sa largeur de contenu. Mesure du 2026-09-10 a
          1024 de large, sur main AVANT le lot 0a : la barre reclamait 1507 px
          pour 1024, et ce sont le compteur d'agents et l'horloge qui sortaient
          de l'ecran, en silence (`overflow-hidden` : ca ne defile pas, ca
          disparait). Avec `min-w-0`, c'est le quota qui cede, et il cede le
          premier parce qu'il est la seule cellule extensible.
          `@container` porte sur la CELLULE et pas sur la fenetre : c'est la
          largeur disponible ICI qui decide de la forme compacte, et elle ne
          depend pas que de la fenetre (le nombre d'onglets joue aussi).

          `min-w-0` EST DEVENU UNE CEINTURE, et il faut le dire : mesure du
          2026-09-11, le retirer ne change plus rien (0 px de debord aux trois
          largeurs). `container-type: inline-size` - pose par `@container` -
          detache deja la largeur de cette cellule de celle de son contenu. Il
          reste parce qu'il ne coute rien et qu'il redeviendrait porteur le jour
          ou la requete de conteneur partirait ; il n'est PAS ce qui garantit
          que la barre tient. Ce qui la garantit est la forme compacte
          elle-meme, et c'est elle que le levier de falsification casse. */}
      <div
        data-cellule="quota"
        className="@container flex min-w-0 flex-1 items-stretch justify-end overflow-hidden"
      >
        <JaugeQuota quota={quota} />
      </div>

      {/* L'INTERRUPTEUR DE THEME EST LA PREMIERE CELLULE DE LA DROITE (design
          system 5.1). Il est pose depuis le lot 0a parce que le theme a besoin
          d'une porte visible ; cette barre-ci le garde a sa place. */}
      <InterrupteurTheme />

      {/* LA FLOTTE. La maquette ecrit "2 ACTIFS" avec le nombre en ORANGE ;
          l'application garde le chiffre en ENCRE, et c'est un ecart NOMME. La
          regle de juillet, reconduite au lot 0a dans index.css, reserve
          l'orange a ce sur quoi on peut agir - un compte d'agents informe, on
          n'agit pas dessus. Sur un ecran ou six choses sont orange, l'orange ne
          designe plus rien.

          LE DENOMINATEUR A ETE RETIRE LE 15/09, par decision de Matteo (ordre
          2026-09-15-2106, sous-lot 1) : « pas besoin du nombre total, le but est
          de voir le nombre qui tourne ». Ce commentaire le defendait jusque-la,
          contre la maquette ("2" seul ne dirait pas la meme chose selon qu'il y
          a quatre agents ou douze) ; la justification part avec le chiffre
          plutot que de rester derriere un code qui ne l'applique plus. D7 : le
          total declare n'est pas perdu, il reste dans l'infobulle du compte.
          Accord : "0 actif", "1 actif", "2 actifs". */}
      <div className="flex flex-none items-center gap-5 border-l border-rk-line px-4 min-[1280px]:gap-6 min-[1280px]:px-5">
        <span
          className="flex items-baseline gap-2 whitespace-nowrap"
          title={`${agentsActifs} agent${agentsActifs > 1 ? "s" : ""} dont le processus tourne, sur ${agentsTotal} déclaré${agentsTotal > 1 ? "s" : ""}. Un agent arrêté ou tombé en erreur n'est pas compté.`}
        >
          <span
            data-chiffre="agents"
            className="text-[17px] font-bold tracking-[-0.03em] text-rk-bright tabular-nums"
          >
            {agentsActifs}
          </span>
          <span className="rk-libelle-fin">{agentsActifs > 1 ? "actifs" : "actif"}</span>
        </span>
        {/* L'HORLOGE A ETE RETIREE DE LA BARRE le 12/09 (finitions d'accueil,
            point 1, decision de Matteo : doublon avec la grande horloge du ciel).
            CE QUE CELA COUTE, ecrit ici et au BACKLOG : le ciel n'existe que sur
            l'onglet Accueil ET seulement s'il y a au moins un agent. Sur
            Planning, Graphe, Projets, Reglages, et au premier lancement, il n'y a
            donc PLUS D'HEURE nulle part. Et le rideau de chargement perd sa cible
            de repli : au premier lancement il COUPE au lieu de voler
            (RideauChargement.tsx, et verify:rideau l'asserte). Matteo assume et
            reprendra ; l'option gardee au BACKLOG est le masquage CONDITIONNEL,
            qui rendrait l'heure partout sauf la ou le ciel la montre deja.
            `useHeureMinute` n'est PAS touche : il vit dans le meme fichier
            Horloge.tsx et reste la source d'heure du ciel, de la flotte et du
            rideau. */}
      </div>
    </header>
  );
}

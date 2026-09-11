// LES CONNECTEURS claude.ai D'UN AGENT - moindre privilege, statut reel.
//
// Meme discipline que l'ecran des serveurs MCP juste au-dessus : cet ecran
// touche a ce que l'agent PEUT VOIR. Un connecteur coche est monte pour lui au
// prochain demarrage ; un connecteur decoche ne l'est pas. La liste par defaut
// n'est donc pas "tout ce qui existe", c'est "tout ce que cet agent voit".
//
// ------------------------------------------------------------------------
// CHARGEMENT N'EST PAS ABSENCE (la seule regle dure de cet ecran).
//
// Le premier releve de statut est un cold-start : il peut prendre plus de
// trente secondes. Tant que `statut.chargement` est vrai - et tant qu'aucun
// statut n'est encore arrive - les pastilles disent "statut en cours", jamais
// "non connecte". Afficher une deconnexion pendant la chauffe ferait croire a
// une absence la ou il n'y a qu'une mesure en cours : ce serait le meme
// mensonge que l'ecran des droits combat, dans l'autre sens.
//
// Flux : un premier `agent.connecteurs` avec attendre:false rend tout de suite
// les attribues et le catalogue, avec chargement:true. On sonde ensuite
// `connecteurs.statut` toutes les trois secondes jusqu'a chargement:false, puis
// on fige les pastilles. Le polling se coupe au demontage et au changement
// d'agent (garde `vivant`), jamais il ne setState apres coup.
//
// ------------------------------------------------------------------------
// UN AJOUT OU UN RETRAIT NE PREND PAS EFFET A CHAUD. Le moteur repond toujours
// redemarrage_requis:true : les connecteurs montes le sont a l'ouverture de la
// session. On le DIT apres chaque bascule, exactement comme la personnalite et
// les serveurs MCP - une ecriture dont l'effet est differe sans le dire serait
// un mensonge.

import { useEffect, useState } from "react";
import { agentHost, type AgentStatus } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { grouperParProvider } from "@/lib/groupes-provider.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { CarteProvider, SectionReglage } from "./CarteProvider";

interface DefConnecteur {
  nom: string;
  url: string;
  /** Id de provider servi par le moteur (connecteurs-par-agent.mjs). Optionnel :
   *  un moteur plus ancien ne l'envoie pas, l'item tombe alors en "Non attribué"
   *  plutot que de casser l'ecran. */
  provider?: string;
}

/** Releve de statut, GLOBAL (tous connecteurs connus), rendu par le moteur.
 *  `statuts` : id -> "connected" | "needs-auth" | "absent" | autre. */
interface StatutConnecteurs {
  chargement: boolean;
  mesure_a: string | null;
  statuts: Record<string, string>;
}

interface VueConnecteurs {
  slug: string;
  attribues: string[];
  catalogue: Record<string, DefConnecteur>;
  statut: StatutConnecteurs;
}

interface ReponseBascule {
  slug: string;
  attribues: string[];
  redemarrage_requis: boolean;
}

export function ConnecteursAgent({
  agent,
  providers,
  onEcrit,
}: {
  agent: AgentStatus;
  // Le registre des noms de provider, servi par le moteur (providers.catalogue)
  // et descendu par le panneau : un second exemplaire cote front deriverait au
  // premier arbitrage.
  providers: Record<string, { nom: string }>;
  /** Une bascule a abouti (pied des reglages, lot 2d). */
  onEcrit?: (differe: boolean) => void;
}) {
  const [vue, setVue] = useState<VueConnecteurs | null>(null);
  const [statut, setStatut] = useState<StatutConnecteurs | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Erreur d'une bascule (ajout/retrait), distincte de l'erreur de lecture :
  // l'une casse toute la surface, l'autre est locale au geste.
  const [erreurGeste, setErreurGeste] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Bascule en vol : on desactive la ligne concernee pour eviter un double
  // appel qui laisserait l'etat local et le moteur en desaccord.
  const [enVol, setEnVol] = useState<string | null>(null);

  // FETCH INITIAL + POLLING DU STATUT. Un seul effet, une seule garde de vie.
  useEffect(() => {
    let vivant = true;
    let timer: number | null = null;

    const sonder = () => {
      agentHost
        .request<StatutConnecteurs>("connecteurs.statut", {})
        .then((s) => {
          if (!vivant) return;
          setStatut(s);
          // On ne fige les pastilles que lorsque la chauffe est finie. Tant
          // qu'elle dure, on repose une sonde - jamais on ne conclut a une
          // deconnexion faute de mesure.
          if (s.chargement) timer = window.setTimeout(sonder, 3000);
        })
        .catch((e) => {
          if (!vivant) return;
          // Un echec de sonde ne doit pas boucler ni casser la surface : on le
          // dit et on s'arrete. Les attribues restent lisibles, seul le statut
          // manque - et il se marque "statut en cours" plutot que faux.
          setErreur(String((e as Error)?.message ?? e));
        });
    };

    agentHost
      .request<VueConnecteurs>("agent.connecteurs", { slug: agent.slug, attendre: false })
      .then((v) => {
        if (!vivant) return;
        setVue(v);
        setStatut(v.statut);
        setErreur(null);
        if (v.statut.chargement) timer = window.setTimeout(sonder, 3000);
      })
      .catch((e) => {
        if (vivant) setErreur(String((e as Error)?.message ?? e));
      });

    return () => {
      vivant = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [agent.slug]);

  const basculer = async (id: string, attribue: boolean) => {
    setErreurGeste(null);
    setMessage(null);
    setEnVol(id);
    const method = attribue ? "agent.connecteurs.retirer" : "agent.connecteurs.ajouter";
    try {
      const r = await agentHost.request<ReponseBascule>(method, {
        slug: agent.slug,
        connecteur: id,
      });
      // La reponse fait FOI de la nouvelle liste des attribues - on ne modifie
      // pas la liste a la main de notre cote, on prend celle du moteur.
      setVue((v) => (v ? { ...v, attribues: r.attribues } : v));
      const nom = vue?.catalogue[id]?.nom ?? id;
      setMessage(
        `${nom} ${attribue ? "retiré" : "ajouté"} · prendra effet au prochain démarrage de ${agent.name}`,
      );
      onEcrit?.(r.redemarrage_requis !== false);
    } catch (e) {
      setErreurGeste(String((e as Error)?.message ?? e));
    } finally {
      setEnVol(null);
    }
  };

  // LA SURFACE EXISTE DES LE PREMIER RENDU, lecture et echec compris. Meme
  // regle que l'ecran des serveurs MCP : un panneau qui disparait quand il ne
  // sait pas est la pire facon de ne pas savoir.
  if (!vue) {
    return (
      <div data-surface="connecteurs-agent">
        <SectionReglage titre="Connecteurs claude.ai">
          {erreur ? (
            <p className="rk-prose rk-prose-fort">
              Les connecteurs de {agent.name} n’ont pas pu être lus : {erreur}
            </p>
          ) : (
            <p className="rk-prose">Lecture des connecteurs…</p>
          )}
        </SectionReglage>
      </div>
    );
  }

  // Les items, TRIÉS PAR NOM AVANT groupement : l'ordre dans une carte suit
  // l'entrée (le groupement est stable), c'est donc ici qu'il se décide.
  const items = Object.keys(vue.catalogue)
    .map((id) => ({
      id,
      nom: vue.catalogue[id]?.nom ?? id,
      url: vue.catalogue[id]?.url ?? "",
      provider: vue.catalogue[id]?.provider,
      actif: vue.attribues.includes(id),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  const groupes = grouperParProvider(items, providers, {
    triSuitActifs: uiSabotaged("groupes-tri-suit-actifs"),
    toutReplie: uiSabotaged("groupes-tout-replie"),
  });

  const attribues = new Set(vue.attribues);
  const enChauffe = !statut || statut.chargement;
  // Compte des connectes : n'a de sens qu'une fois la chauffe finie. Pendant la
  // mesure, on ne compte rien - on le dit.
  const nbConnectes = enChauffe
    ? null
    : vue.attribues.filter((id) => statut!.statuts[id] === "connected").length;

  const compte =
    items.length === 0
      ? "aucun connu"
      : enChauffe
        ? `${attribues.size} attribué${attribues.size > 1 ? "s" : ""} · statut en cours…`
        : `${attribues.size} attribué${attribues.size > 1 ? "s" : ""} · ${nbConnectes} connecté${(nbConnectes ?? 0) > 1 ? "s" : ""}`;

  return (
    <div data-surface="connecteurs-agent">
      <SectionReglage
        titre="Connecteurs claude.ai"
        compte={compte}
        enTete={
          /* LE SENS DU MOINDRE PRIVILEGE, dit en une phrase. Qui ne lit rien
             d'autre lit au moins la seule chose qui pouvait le surprendre : la
             liste n'est pas ce qui existe, c'est ce que CET agent voit. */
          <p className="rk-prose">
            {agent.name} ne voit que les connecteurs cochés. Décocher en retire l’accès à cet
            agent, sans toucher aux autres.
          </p>
        }
      >
        {items.length === 0 ? (
          <p className="rk-prose">
            Aucun connecteur claude.ai connu. Ils apparaissent ici dès qu’un connecteur est
            déclaré pour le compte.
          </p>
        ) : (
          groupes.map((g) => (
            <CarteProvider
              key={g.provider}
              provider={g.provider}
              nom={g.nom}
              nbItems={g.nbItems}
              nbActifs={g.nbActifs}
              ouvertParDefaut={g.ouvertParDefaut}
            >
              {g.items.map((item, i) => {
                const actif = attribues.has(item.id);
                const occupe = enVol === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-connecteur={item.id}
                    data-attribue={actif ? "oui" : "non"}
                    disabled={occupe}
                    onClick={() => void basculer(item.id, actif)}
                    className={[
                      "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors",
                      i === 0 ? "" : "border-t border-rk-line",
                      occupe ? "opacity-60" : "hover:bg-rk-sel",
                    ].join(" ")}
                  >
                    {/* Case cochee/decochee - meme vocabulaire visuel que les
                        selecteurs modele/effort du panneau. */}
                    <span
                      className={[
                        "flex size-3.5 flex-none items-center justify-center border",
                        actif ? "border-rk-accent" : "border-rk-line",
                      ].join(" ")}
                    >
                      {actif && <span className="size-1.5 bg-rk-accent" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span
                        className={`truncate text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                      >
                        {item.nom}
                      </span>
                      {/* L'url reste visible : c'est elle qui identifie
                          reellement le connecteur monte, le libelle n'est
                          qu'un nom. */}
                      <span className="truncate font-mono text-[11px] text-rk-faint">
                        {item.url || item.id}
                      </span>
                    </span>
                    {/* BADGE DE STATUT REEL, seulement pour les attribues : un
                        connecteur non coche n'est pas monte pour l'agent, il
                        n'a donc pas de statut a montrer. */}
                    {actif && <BadgeStatut id={item.id} statut={statut} />}
                  </button>
                );
              })}
            </CarteProvider>
          ))
        )}

        {statut && !statut.chargement && statut.mesure_a && (
          <span className="text-[11px] text-rk-ghost">
            Statut mesuré {formatRelative(statut.mesure_a)}.
          </span>
        )}

        {message && <span className="rk-libelle-fin">{message}</span>}
        {erreurGeste && <span className="text-[12.5px] text-rk-accent-txt">{erreurGeste}</span>}
        {erreur && vue && (
          <span className="text-[11px] text-rk-ghost">Statut indisponible : {erreur}</span>
        )}
      </SectionReglage>
    </div>
  );
}

// Pastille + libelle d'un connecteur attribue. Regle dure : tant que la mesure
// n'a rien rendu ou qu'elle chauffe, on affiche "statut en cours", JAMAIS une
// deconnexion. Chaque etat porte une pastille ET un mot.
function BadgeStatut({ id, statut }: { id: string; statut: StatutConnecteurs | null }) {
  let pastille: string;
  let libelle: string;
  let ton: string;
  let pulse = false;

  // Les carres du detail 2f (lot 2d) : encre = connecte, orange = a votre
  // attention, tiret = absent, hachure du systeme = pas (encore) mesure.
  if (!statut || statut.chargement) {
    pastille = "rk-carre--creux";
    libelle = "statut en cours…";
    ton = "text-rk-ghost";
    pulse = true;
  } else {
    const s = statut.statuts[id];
    if (s === "connected") {
      pastille = "";
      libelle = "connecté";
      ton = "text-rk-mid";
    } else if (s === "needs-auth") {
      pastille = "rk-carre--orange";
      libelle = "authentification requise";
      ton = "text-rk-accent-txt";
    } else if (s === undefined) {
      // Attribue mais pas encore dans le releve : c'est une absence de mesure,
      // pas une deconnexion. On le nomme comme tel.
      pastille = "rk-carre--creux";
      libelle = "statut non mesuré";
      ton = "text-rk-ghost";
    } else {
      // "absent" ou tout autre etat rendu par le moteur : neutre, verbatim.
      pastille = "rk-carre--tiret";
      libelle = s === "absent" ? "absent" : s;
      ton = "text-rk-ghost";
    }
  }

  return (
    <span
      data-statut={statut && !statut.chargement ? (statut.statuts[id] ?? "non-mesure") : "chargement"}
      className={`flex flex-none items-center gap-1.5 text-[11px] ${ton}`}
    >
      <span aria-hidden="true" className={`rk-carre ${pastille} ${pulse ? "motion-safe:animate-pulse" : ""}`} />
      {libelle}
    </span>
  );
}

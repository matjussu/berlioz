// LES SERVEURS MCP D'UN AGENT - le geste qui manquait.
//
// Mesure du 31/07 : `agent.mcp.etat` et `agent.mcp.valider` existent depuis le
// 24/07 et `grep -rn "agent\.mcp" src` rendait zero. Un agent pouvait porter
// des serveurs declares qui n'avaient aucune chance de demarrer, et il
// n'existait aucun endroit pour les regarder.
//
// ------------------------------------------------------------------------
// CE QUE VALIDER VEUT DIRE, ET CE QUE CA NE VEUT PAS DIRE
//
// Mesure a sec du moteur, `sidecar/probe-mcp-validation.mjs`, 31/07, six
// passes. Trois faits, et les mots de cet ecran en decoulent.
//
// 1. LE VERROU TIENT. Tant que l'empreinte ne concorde pas, `serveursAMonter`
//    rend `{}`, et c'est la seule source de ce qui est remis au SDK
//    (agent-child.mjs:614). Ici, contrairement a `allowed_tools`, la promesse
//    de blocage est vraie : l'ecran a le droit d'ecrire "rien ne demarrera".
//
// 2. MAIS VALIDE NE VEUT PAS DIRE SUR. `valider()` compare une empreinte. Elle
//    n'ouvre pas la commande, ne resout pas le binaire, ne verifie aucune
//    signature. Une empreinte validee est un constat de non-changement depuis
//    le dernier regard humain. Un ecran qui laisserait croire a une inspection
//    fabriquerait la garantie qu'on croit avoir - et cette fois sur de
//    l'execution de commande, pas sur une demande d'approbation.
//
// 3. ET PERIMER N'ETEINT RIEN. `serveursAMonter` est appelee UNE fois, a
//    l'ouverture de la session. Un agent qui tourne garde la surface avec
//    laquelle il a demarre. Si la declaration change pendant qu'il travaille,
//    ses serveurs deja demarres continuent de s'executer jusqu'a son arret.
//    C'est le malentendu le plus dangereux de cet ecran : un rouge
//    "validation perimee" se lit spontanement "c'est coupe". La phrase qui le
//    dissipe est une garantie faite de TEXTE, donc la plus facile a perdre en
//    passant - elle a son propre levier de falsification.
//
// ------------------------------------------------------------------------
// LES VALEURS D'ENVIRONNEMENT NE SORTENT PAS
//
// Arbitrage du 31/07 : cles visibles, valeurs masquees, aucun bouton reveler.
// Motif : des captures de cet ecran sont produites et poussees sur Telegram, et
// un bouton reveler finirait dans l'une d'elles - un vecteur qui prouve que le
// bouton marche doit l'actionner, et il capture ce qu'il voit.
//
// Le masquage n'affaiblit pas la promesse, et c'est ce qui rend l'arbitrage
// facile : l'empreinte COUVRE les valeurs. Une valeur qui change perime la
// validation, sans qu'on ait eu besoin de la voir. Mais il faut le DIRE,
// sinon le masquage devient un mensonge par omission - on croirait valider ce
// qu'on voit.

import { useEffect, useState } from "react";
import { agentHost, type AgentStatus } from "@/lib/agentHost";
import { STATUS } from "@/lib/status-agent.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";
import { grouperParProvider } from "@/lib/groupes-provider.mjs";
import { CarteProvider, SectionReglage } from "./CarteProvider";

/** Etats du moteur (`sidecar/src/mcp/declares.mjs`, export ETAT). */
const ETAT = {
  AUCUN: "aucun",
  ATTENTE: "en-attente-de-validation",
  PERIME: "validation-perimee",
  VALIDE: "valide",
  ILLISIBLE: "illisible",
} as const;

interface ServeurDeclare {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
}

interface VueMcp {
  slug: string;
  declares: Record<string, ServeurDeclare>;
  valides: string[];
  valide_le: string | null;
  empreinte: string | null;
  etat: string;
  raison: string | null;
  monte: string[];
  /** nom de serveur -> id de provider, joint par le moteur (providers.mjs).
   *  Table OUVERTE : un serveur importe et inconnu rend "non-attribue". */
  providers?: Record<string, string>;
}

const dateCourte = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
};

export function McpAgent({
  agent,
  providers,
  onEcrit,
}: {
  agent: AgentStatus;
  providers: Record<string, { nom: string }>;
  /** Une validation a abouti (pied des reglages, lot 2d). */
  onEcrit?: (differe: boolean) => void;
}) {
  const [vue, setVue] = useState<VueMcp | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const charger = () =>
    agentHost
      .request<VueMcp>("agent.mcp.etat", { slug: agent.slug })
      .then((v) => {
        setVue(v);
        setErreur(null);
      })
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));

  useEffect(() => {
    void charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.slug]);

  // LA SURFACE EXISTE DES LE PREMIER RENDU, y compris pendant la lecture et
  // surtout en cas d'echec. Meme regle que l'ecran des droits : un panneau qui
  // disparait quand il ne sait pas est la pire facon de ne pas savoir - ni
  // l'utilisateur ni un vecteur n'auraient de trace qu'il aurait du etre la.
  if (!vue) {
    return (
      <div data-surface="mcp-agent">
        <SectionReglage titre="Serveurs MCP">
          {erreur ? (
            <p className="rk-prose rk-prose-fort">
              Les serveurs MCP de {agent.name} n’ont pas pu être lus : {erreur}
            </p>
          ) : (
            <p className="rk-prose">Lecture des serveurs déclarés…</p>
          )}
        </SectionReglage>
      </div>
    );
  }

  const noms = Object.keys(vue.declares);
  const enCours = agent.status !== STATUS.STOPPED;
  // LE GESTE N'EST OFFERT QUE LA OU LE MOTEUR L'ACCEPTE. Il refuse un ensemble
  // vide ("il n'y a rien a valider") et un magasin illisible : un bouton qui
  // echoue toujours est un mensonge de petite taille, mais un mensonge.
  const gestePossible = vue.etat === ETAT.ATTENTE || vue.etat === ETAT.PERIME;

  const valider = async () => {
    setRefus(null);
    setMessage(null);
    if (uiSabotaged("mcp-geste-debranche")) return;
    try {
      // ON CITE L'EMPREINTE QU'ON A AFFICHEE, jamais rien d'autre.
      //
      // Mesure du 31/07 : `valider()` accepte `empreinte_vue: null` et tamponne
      // alors ce qui est AU DISQUE. La comparaison n'a lieu que si l'appelant
      // fournit l'empreinte - la garantie est donc portee ICI. Un ecran qui
      // omettrait ce champ validerait une declaration modifiee depuis son
      // affichage, ce qui est exactement la porte que ce geste ferme.
      const r = await agentHost.request<{ valides: string[]; valide_le: string }>(
        "agent.mcp.valider",
        {
          slug: agent.slug,
          empreinte: uiSabotaged("mcp-valide-sans-empreinte") ? null : vue.empreinte,
        },
      );
      setMessage(
        `${r.valides.length} serveur${r.valides.length > 1 ? "s" : ""} · démarreront au prochain lancement de ${agent.name}`,
      );
      onEcrit?.(true);
    } catch (e) {
      // UN REFUS EST DIT, ET IL EST MOTIVE. Le moteur distingue "la déclaration
      // a changé depuis l'affichage" de "il n'y a rien à valider" ; les taire
      // laisserait un bouton sans effet et sans explication.
      setRefus(String((e as Error)?.message ?? e));
    }
    await charger();
  };

  // Les serveurs declares, groupes par provider. C'est la seule des trois
  // sections dont la table est OUVERTE : un serveur arrive par le mcp.json de
  // l'agent, qu'un import remplit librement. Un nom inconnu tombe donc en
  // "Non attribué", qui est un groupe vrai - et surtout pas en "Maison", qui
  // ferait passer un import tiers pour du code de la maison.
  //
  // `actif: true` POUR TOUS, et ce n'est pas une facilite.
  //
  // Dans les deux autres sections, la liste est un CATALOGUE GLOBAL qu'on filtre :
  // la plupart des items n'appartiennent pas a cet agent, et replier ce qui ne
  // le concerne pas est exactement ce qu'on veut. Ici la liste est deja
  // l'inventaire PROPRE de l'agent - elle vient de son mcp.json. Tout ce qui
  // s'affiche est donc, par construction, attribue.
  //
  // Mesure du 09/09 qui a tranche : en prenant "actif = le serveur demarrera",
  // un agent dont la declaration n'a jamais ete validee (etat en-attente, ou
  // rien ne monte) voyait TOUTES ses cartes repliees - alors que cet ecran
  // existe pour lui faire relire ces declarations avant de les valider. Le repli
  // cachait precisement ce qu'on venait regarder.
  //
  // Le fait qu'un serveur demarre ou non reste dit, sur chaque ligne.
  const items = noms
    .map((nom) => ({
      id: nom,
      nom,
      provider: vue.providers?.[nom],
      actif: true,
      monte: vue.monte.includes(nom),
      srv: vue.declares[nom] ?? {},
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  const groupes = grouperParProvider(items, providers, {
    triSuitActifs: uiSabotaged("groupes-tri-suit-actifs"),
    toutReplie: uiSabotaged("groupes-tout-replie"),
  });

  return (
    <div data-surface="mcp-agent" data-etat={vue.etat}>
      <SectionReglage
        titre="Serveurs MCP"
        compte={
          noms.length === 0
            ? "aucun déclaré"
            : `${noms.length} déclaré${noms.length > 1 ? "s" : ""} · ${vue.monte.length} démarrera${vue.monte.length > 1 ? "ient" : ""}`
        }
        enTete={
          /* LA PHRASE QUI EMPECHE LE MALENTENDU, repliee mais atteignable. Le
             libelle du depliant porte deja l'essentiel : qui n'ouvre jamais ce
             detail lit quand meme la seule chose qui pouvait le tromper. */
          <details className="rk-prose">
            <summary className="cursor-pointer text-rk-dim transition-colors hover:text-rk-bright">
              Valider, c’est dire que vous les avez vus - pas qu’ils sont sûrs
            </summary>
            <p className="mt-2">
              Roster compare une empreinte de ce qui est déclaré. Il ne regarde pas ce que la
              commande fait, ne résout pas le binaire, ne contrôle aucune signature. Tant que
              l’empreinte concorde, ces serveurs démarrent avec l’agent ; dès que la déclaration
              change, plus rien ne démarre tant que vous ne l’avez pas revue.
            </p>
          </details>
        }
      >
        {vue.etat === ETAT.ILLISIBLE && (
          <p className="rk-prose rk-prose-fort">
            Le magasin des serveurs de {agent.name} n’est pas lisible. Rien ne démarrera, et rien
            ne peut être validé tant qu’il n’est pas réparé.
          </p>
        )}

        {noms.length === 0 && vue.etat !== ETAT.ILLISIBLE && (
          <p className="rk-prose">
            Aucun serveur MCP déclaré pour {agent.name}. Les déclarations arrivent avec l’import
            d’un dossier, elles ne se saisissent pas ici.
          </p>
        )}

        {/* LES COMMANDES EN ENTIER, JAMAIS TRONQUEES. On demande a un humain de
            repondre de commandes : c'est souvent la fin de la ligne qui porte
            ce qu'elle fait. On resserre l'espacement, jamais le contenu. */}
        {groupes.map((g) => (
          <CarteProvider
            key={g.provider}
            provider={g.provider}
            nom={g.nom}
            nbItems={g.nbItems}
            nbActifs={g.nbActifs}
            ouvertParDefaut={g.ouvertParDefaut}
          >
            {g.items.map((item, i) => {
              const cles = Object.keys(item.srv.env ?? {});
              return (
                <div
                  key={item.id}
                  data-serveur={item.id}
                  data-monte={item.monte ? "oui" : "non"}
                  className={[
                    "px-3.5 py-2.5",
                    i === 0 ? "" : "border-t border-rk-line",
                  ].join(" ")}
                >
                  <div className="flex items-center gap-2">
                    {/* L'etat en carre (detail 2f), toujours avec son mot a cote :
                        encre = demarrera, orange = a valider, tiret = ni l'un ni
                        l'autre (magasin illisible). */}
                    <span
                      aria-hidden="true"
                      className={`rk-carre ${item.monte ? "" : gestePossible ? "rk-carre--orange" : "rk-carre--tiret"}`}
                    />
                    <span className="text-[12.5px] text-rk-bright">{item.nom}</span>
                    <span className="text-[11px] text-rk-ghost">
                      {item.monte ? "démarrera" : "ne démarrera pas"}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] leading-relaxed break-all text-rk-dim">
                    {[item.srv.command ?? "", ...(item.srv.args ?? [])].join(" ")}
                  </div>
                  {cles.length > 0 && (
                    <div className="mt-1 text-[11px] text-rk-ghost">
                      {cles.length} variable{cles.length > 1 ? "s" : ""} d’environnement, valeurs
                      masquées : {cles.join(", ")}. Elles font partie de ce que vous validez sans
                      les voir.
                    </div>
                  )}
                </div>
              );
            })}
          </CarteProvider>
        ))}

        {/* LEVIER DE VOCABULAIRE. La garantie de cet ecran EST le choix des
            mots - "je les ai vus" et non "ils sont surs". */}
        {vue.etat === ETAT.ATTENTE &&
          (uiSabotaged("mcp-vocabulaire-affirmatif") ? (
            <p className="rk-prose">
              Ces serveurs sont sûrs : Roster a vérifié leurs commandes. Validez-les pour les
              autoriser.
            </p>
          ) : (
            <p className="rk-prose">
              Ces serveurs sont déclarés mais n’ont jamais été montrés à personne : aucun ne
              démarrera avec {agent.name} tant que vous ne les aurez pas validés.
            </p>
          ))}

        {vue.etat === ETAT.PERIME &&
          (uiSabotaged("mcp-vocabulaire-affirmatif") ? (
            <p className="rk-prose rk-prose-fort">
              La déclaration a changé : ces serveurs sont bloqués, {agent.name} les a arrêtés.
            </p>
          ) : (
            <p className="rk-prose rk-prose-fort">
              La déclaration a changé depuis la dernière validation. Plus aucun de ces serveurs
              ne démarrera au prochain lancement de {agent.name} tant que vous ne l’aurez pas
              revue.
            </p>
          ))}

        {vue.etat === ETAT.VALIDE && (
          <p className="rk-prose">
            Vus et validés le {dateCourte(vue.valide_le) ?? "—"}. Ils démarreront au prochain
            lancement de {agent.name}.
          </p>
        )}

        {/* CE QU'UNE PEREMPTION NE FAIT PAS, et c'est la phrase la plus
            importante de l'ecran : une session vivante garde la surface avec
            laquelle elle a demarre. Sans elle, le rouge ci-dessus se lit
            "c'est coupe" alors que les commandes tournent encore. */}
        {enCours && noms.length > 0 && !uiSabotaged("mcp-session-vivante-muette") && (
          <p data-session-vivante className="rk-prose rk-prose-fort">
            {agent.name} tourne en ce moment. Ce réglage ne touche que son prochain démarrage :
            les serveurs lancés avec sa session en cours continuent de s’exécuter jusqu’à son
            arrêt.
          </p>
        )}

        {vue.empreinte && (
          <div className="font-mono text-[11px] break-all text-rk-ghost">
            empreinte montrée : {vue.empreinte.slice(0, 19)}…
          </div>
        )}

        {gestePossible && (
          <div className="flex items-center gap-3">
            <button type="button" data-geste="valider" className="rk-btn" onClick={valider}>
              {vue.etat === ETAT.PERIME ? "Revoir et valider" : "Valider ces serveurs"}
            </button>
            {message && <span className="rk-libelle-fin">{message}</span>}
            {refus && <span className="text-[12.5px] text-rk-accent-txt">{refus}</span>}
          </div>
        )}
      </SectionReglage>
    </div>
  );
}

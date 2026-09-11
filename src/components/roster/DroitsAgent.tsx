// LES DROITS D'UN AGENT - le geste qui manquait.
//
// Mesure de couverture du 30/07 : `agent.droits` existait cote moteur, verbe
// distinct de `agent.confort` depuis la scission du 22/07, et AUCUN ecran ne
// l'appelait. Le seul champ classe "droit" est `allowed_tools`, et il
// n'apparaissait dans `src/` que dans un commentaire.
//
// ------------------------------------------------------------------------
// LE PIEGE DE CET ECRAN, ET IL EST LE SUJET
//
// `allowed_tools` NE DIT PAS ce que l'agent a le droit de faire. Il dit ce qui
// passe SANS APPROBATION. Tout ce qui n'y figure pas n'est pas interdit : il
// traverse le centre d'approbation, et c'est un humain qui tranche.
//
// Un ecran qui laisserait croire l'inverse serait pire que pas d'ecran du
// tout. Quelqu'un retirerait `Bash` de la liste en pensant l'avoir interdit,
// verrait la liste sans `Bash`, et se croirait protege - alors qu'il aurait
// seulement demande a etre reveille. C'est exactement la forme de faute que ce
// produit existe pour empecher : une garantie qu'on croit avoir.
//
// Le libelle de l'ecran dit donc "sans approbation", jamais "autorise", et le
// texte explique ce que retirer un outil FAIT reellement.
//
// ------------------------------------------------------------------------
// L'EFFET EST DIFFERE, ET CA SE DIT
//
// Une session tourne avec les droits qu'elle avait AU DEMARRAGE : le SDK lit
// ses options a l'ouverture. Modifier la liste pendant qu'un agent tourne
// n'change rien a son tour en cours. On compare donc le disque a ce que la
// session vivante utilise, et on le montre quand les deux different - au lieu
// d'afficher une valeur qui a l'air appliquee.

import { useEffect, useState } from "react";
import { agentHost, type AgentStatus } from "@/lib/agentHost";
import { STATUS } from "@/lib/status-agent.mjs";

interface VueDroits {
  agent: string;
  allowed_tools: string[];
  actifs: string[] | null;
  session_en_cours: boolean;
}

/** Outils que le produit propose en un clic. La liste n'est PAS fermee : le
 *  champ libre reste, parce qu'un serveur MCP ajoute demain porte des noms
 *  qu'aucune liste ecrite aujourd'hui ne peut contenir. */
const COURANTS = ["Read", "Glob", "Grep", "Write", "Edit", "Bash", "WebFetch", "WebSearch"];

export function DroitsAgent({
  agent,
  onBrouillon,
  onEcrit,
}: {
  agent: AgentStatus;
  /** Le brouillon differe-t-il de ce qui est enregistre ? (point de l'onglet, lot 2d) */
  onBrouillon?: (modifie: boolean) => void;
  /** Une ecriture a abouti ; `differe` : son effet attend le prochain demarrage. */
  onEcrit?: (differe: boolean) => void;
}) {
  const [vue, setVue] = useState<VueDroits | null>(null);
  const [brouillon, setBrouillon] = useState<string[] | null>(null);
  const [ajout, setAjout] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const charger = () =>
    agentHost
      .request<VueDroits>("agent.droits.lire", { agent: agent.slug })
      .then((v) => {
        setVue(v);
        setBrouillon(v.allowed_tools);
      })
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));

  useEffect(() => {
    void charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.slug]);

  // LE BROUILLON SE SIGNALE A SON ONGLET (lot 2d) : changer d'onglet ne le jette
  // pas, mais sans signe on l'oublierait. Calcule AVANT le retour anticipe
  // ci-dessous : un hook ne se saute pas.
  const brouillonModifie = Boolean(
    vue && brouillon && JSON.stringify(brouillon) !== JSON.stringify(vue.allowed_tools),
  );
  useEffect(() => {
    onBrouillon?.(brouillonModifie);
  }, [brouillonModifie, onBrouillon]);

  // LA SURFACE EXISTE DES LE PREMIER RENDU, y compris pendant la lecture et
  // surtout en cas d'echec. Premiere version : elle n'apparaissait qu'une fois
  // les droits charges. Une lecture qui echoue laissait donc un ecran de
  // reglages sans aucune trace qu'une section de droits aurait du s'y trouver -
  // ni pour l'utilisateur, ni pour un vecteur. Un panneau qui disparait quand
  // il ne sait pas est la pire facon de ne pas savoir.
  if (!vue || !brouillon) {
    return (
      <div data-surface="droits-agent" className="flex flex-col gap-2">
        <span className="rk-libelle">Sans approbation</span>
        {erreur ? (
          <p className="rk-prose rk-prose-fort">
            Les droits de {agent.name} n’ont pas pu être lus : {erreur}
          </p>
        ) : (
          <p className="rk-prose">Lecture des droits…</p>
        )}
      </div>
    );
  }

  const modifie = JSON.stringify(brouillon) !== JSON.stringify(vue.allowed_tools);
  // DIVERGENCE AVEC LA SESSION VIVANTE. `actifs` est null quand rien ne
  // tourne : c'est une absence de session, pas une egalite.
  const divergent =
    vue.actifs !== null && JSON.stringify([...vue.actifs].sort()) !== JSON.stringify([...vue.allowed_tools].sort());

  const basculer = (outil: string) =>
    setBrouillon((b) =>
      (b ?? []).includes(outil) ? (b ?? []).filter((o) => o !== outil) : [...(b ?? []), outil],
    );

  const enregistrer = async () => {
    setErreur(null);
    setMessage(null);
    try {
      // `agent.droits`, JAMAIS `agent.update`. Le verbe distinct est ce qui
      // rend comptable "des droits ont-ils ete modifies, et depuis ou" - un
      // evenement qu'on ne peut pas compter est un evenement qu'on ne
      // surveillera pas.
      const r = await agentHost.request<{ refuses?: { champ: string; motif: string }[] }>(
        "agent.droits",
        { agent: agent.slug, origine: "bureau", allowed_tools: brouillon },
      );
      // UN REFUS EST DIT. Le moteur rend `refuses` ; les taire donnerait un
      // ecran qui confirme un reglage mort.
      if (r?.refuses?.length) {
        setErreur(`Refusé : ${r.refuses.map((x) => `${x.champ} (${x.motif})`).join(", ")}`);
      } else {
        setMessage(
          agent.status === STATUS.STOPPED
            ? "Enregistré."
            : `Enregistré · s'appliquera au prochain démarrage de ${agent.name}`,
        );
        onEcrit?.(true);
      }
      await charger();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  };

  return (
    <div data-surface="droits-agent" className="flex flex-col gap-2">
      <div className="flex items-baseline gap-3">
        <span className="rk-libelle">Sans approbation</span>
        <span className="rk-libelle-fin">{brouillon.length} outil{brouillon.length > 1 ? "s" : ""}</span>
      </div>

      {/* LA PHRASE QUI EMPECHE LE MALENTENDU, REPLIEE mais atteignable.
          Resserrage demande le 31/07 : l'ecran prenait trop de place. Elle
          n'est pas de la documentation - sans elle, retirer un outil se lit
          "interdit" et quelqu'un se croit protege par une liste qui ne protege
          pas.
          CE QUI LA REND REPLIABLE SANS PERTE : le libelle du depliant porte
          deja l'essentiel ("ne les interdit pas"). Quelqu'un qui n'ouvre jamais
          ce detail lit quand meme la seule chose qui pouvait le tromper. Le
          detail donne le mecanisme ; le libelle donne l'avertissement. */}
      <details className="rk-prose">
        <summary className="cursor-pointer text-rk-dim transition-colors hover:text-rk-bright">
          S’exécutent sans vous demander · en retirer un ne l’interdit pas
        </summary>
        <p className="mt-2">
          Retirer un outil ne l’interdit pas : il passera par le centre d’approbation, et c’est
          vous qui trancherez à chaque appel.
        </p>
      </details>

      {/* LIGNE COMPACTE, MAIS AUCUNE TRONCATURE. Un "Read, Glob, +2"
          reintroduirait le compte par la fenetre, alors que la seule question
          qu'on se pose ici est "est-ce que Bash est dedans". On resserre donc
          l'espacement et la taille, jamais la LISTE : elle passe a la ligne
          plutot que de se couper. */}
      <div className="flex flex-wrap gap-1.5">
        {[...new Set([...COURANTS, ...brouillon])].map((outil) => {
          const actif = brouillon.includes(outil);
          return (
            <button
              key={outil}
              type="button"
              data-outil={outil}
              data-actif={actif ? "oui" : "non"}
              onClick={() => basculer(outil)}
              className={[
                "border px-2 py-0.5 text-[11px] transition-colors",
                actif
                  ? "border-rk-rule bg-rk-sel text-rk-bright"
                  : "border-rk-line text-rk-dim hover:text-rk-bright",
              ].join(" ")}
            >
              {outil}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          className="rk-champ flex-1"
          value={ajout}
          placeholder="autre outil (ex : mcp__serveur__verbe)"
          aria-label="Ajouter un outil"
          onChange={(e) => setAjout(e.target.value)}
        />
        <button
          type="button"
          className="rk-btn-3"
          disabled={!ajout.trim() || brouillon.includes(ajout.trim())}
          onClick={() => {
            setBrouillon([...brouillon, ajout.trim()]);
            setAjout("");
          }}
        >
          Ajouter
        </button>
      </div>

      {/* DIVERGENCE AVEC LA SESSION EN COURS. On ne la deduit pas du statut :
          on compare la liste du disque a celle que la session a REELLEMENT
          recue au demarrage. */}
      {divergent && (
        <p data-divergence className="rk-prose rk-prose-fort">
          La session en cours de {agent.name} tourne avec {vue.actifs?.length ?? 0} outil
          {(vue.actifs?.length ?? 0) > 1 ? "s" : ""} sans approbation, pas ceux enregistrés ici. Le
          changement prendra à son prochain démarrage.
        </p>
      )}

      <div className="flex items-center gap-3">
        <button type="button" className="rk-btn" disabled={!modifie} onClick={enregistrer}>
          Enregistrer les droits
        </button>
        {modifie && (
          <button
            type="button"
            className="rk-btn-3"
            onClick={() => setBrouillon(vue.allowed_tools)}
          >
            Annuler
          </button>
        )}
        {message && <span className="rk-libelle-fin">{message}</span>}
        {erreur && <span className="text-[12.5px] text-rk-accent-txt">{erreur}</span>}
      </div>
    </div>
  );
}

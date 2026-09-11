// LE ROLE ET LES PAIRS D'UN AGENT (C5) - qui il est, et avec qui il parle.
//
// Deux reglages, DEUX verbes, a dessein (meme principe que confort vs droits) :
//   - le ROLE est un CONFORT (texte libre, description) : il dit a ses pairs a
//     qui confier quoi. Enregistre via `agent.update`.
//   - les PAIRS sont un DROIT (permission de communiquer ET reveiller) :
//     enregistres via `agent.pairs`, verbe distinct, desktop-only, et TRACE a
//     chaque modif (garde-fou visibilite). Les melanger sous un seul bouton
//     brouillerait la reponse a "le graphe a-t-il change, et depuis ou".
//
// LE GRAPHE EST BIDIRECTIONNEL, ET C'EST LE POINT A NE PAS RATER : cocher un
// pair depuis l'ecran de CET agent ouvre le canal DANS LES DEUX SENS. On pose
// une seule arete ; l'autre agent la voit apparaitre dans SON panneau par
// derivation, sans qu'on refasse la manip. La note sous les chips le dit, pour
// que l'effet ne surprenne pas.
//
// PAS DE SAISIE LIBRE pour les pairs : uniquement des agents EXISTANTS (chips
// derives de la liste d'agents). Un nom tape a la main serait une reference
// morte des qu'on renomme ou supprime l'agent vise.
//
// L'EFFET EST DIFFERE : l'annuaire scope d'un agent est injecte a son DEMARRAGE.
// Modifier ses pairs pendant qu'il tourne ne change pas son tour en cours - on
// le dit, comme l'ecran des droits.

import { useEffect, useState } from "react";
import { agentHost, type AgentStatus } from "@/lib/agentHost";
import { STATUS } from "@/lib/status-agent.mjs";

export function RolePairsAgent({
  agent,
  agents,
  onChanged,
  onBrouillon,
  onEcrit,
}: {
  agent: AgentStatus;
  agents: AgentStatus[];
  onChanged?: () => void;
  /** Role ou pairs modifies sans etre enregistres ? (point de l'onglet, lot 2d) */
  onBrouillon?: (modifie: boolean) => void;
  /** Une ecriture a abouti ; `differe` : son effet attend le prochain demarrage DE CET agent. */
  onEcrit?: (differe: boolean) => void;
}) {
  const [role, setRole] = useState<string>(agent.description ?? "");
  const [roleMsg, setRoleMsg] = useState<string | null>(null);
  const [pairs, setPairs] = useState<string[] | null>(null); // enregistres
  const [brouillon, setBrouillon] = useState<string[] | null>(null); // en cours d'edition
  const [erreur, setErreur] = useState<string | null>(null);
  const [pairsMsg, setPairsMsg] = useState<string | null>(null);

  const chargerPairs = () =>
    agentHost
      .request<{ agent: string; pairs: string[] }>("agent.pairs.lire", { agent: agent.slug })
      .then((v) => {
        setPairs(v.pairs);
        setBrouillon(v.pairs);
      })
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));

  useEffect(() => {
    setRole(agent.description ?? "");
    setRoleMsg(null);
    setPairsMsg(null);
    void chargerPairs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.slug]);

  // Les candidats : tous les autres agents (jamais soi-meme : on ne se relie pas
  // a soi). Tries pour un rendu stable.
  const candidats = agents
    .filter((a) => a.slug !== agent.slug)
    .sort((a, b) => (a.name ?? a.slug).localeCompare(b.name ?? b.slug));

  const roleModifie = (role ?? "") !== (agent.description ?? "");
  const pairsModifies =
    brouillon !== null && pairs !== null && JSON.stringify([...brouillon].sort()) !== JSON.stringify([...pairs].sort());

  // Le brouillon (role OU pairs) se signale a son onglet (lot 2d).
  const brouillonModifie = roleModifie || pairsModifies;
  useEffect(() => {
    onBrouillon?.(brouillonModifie);
  }, [brouillonModifie, onBrouillon]);

  const basculer = (slug: string) =>
    setBrouillon((b) => ((b ?? []).includes(slug) ? (b ?? []).filter((s) => s !== slug) : [...(b ?? []), slug]));

  const enregistrerRole = async () => {
    setErreur(null);
    setRoleMsg(null);
    try {
      await agentHost.request("agent.update", { agent: agent.slug, origine: "bureau", description: role });
      setRoleMsg("Rôle enregistré.");
      // Le role n'attend rien de CET agent : il entre dans l'annuaire de ses
      // pairs a LEUR demarrage.
      onEcrit?.(false);
      onChanged?.();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  };

  const enregistrerPairs = async () => {
    setErreur(null);
    setPairsMsg(null);
    try {
      await agentHost.request("agent.pairs", { agent: agent.slug, origine: "bureau", pairs: brouillon });
      setPairsMsg(
        agent.status === STATUS.STOPPED
          ? "Pairs enregistrés."
          : `Pairs enregistrés · l'annuaire sera à jour au prochain démarrage de ${agent.name}`,
      );
      onEcrit?.(true);
      await chargerPairs();
      onChanged?.();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  };

  return (
    <div data-surface="role-pairs-agent" className="flex flex-col gap-4">
      {/* ---------- ROLE ---------- */}
      <div className="flex flex-col gap-2">
        <span className="rk-libelle">Rôle</span>
        <input
          className="rk-champ"
          value={role}
          data-champ="role"
          placeholder="ex : orchestrateur Telegram, mémoire long-terme…"
          aria-label="Rôle de l'agent"
          onChange={(e) => setRole(e.target.value)}
        />
        <p className="rk-prose text-rk-dim">
          Texte libre. C'est ce que les autres agents voient de lui dans leur annuaire, pour savoir à qui confier quoi.
        </p>
        <div className="flex items-center gap-3">
          <button type="button" className="rk-btn" disabled={!roleModifie} onClick={enregistrerRole}>
            Enregistrer le rôle
          </button>
          {roleMsg && <span className="rk-libelle-fin">{roleMsg}</span>}
        </div>
      </div>

      {/* ---------- PAIRS ---------- */}
      <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
        <div className="flex items-baseline gap-3">
          <span className="rk-libelle">Pairs autorisés</span>
          <span className="rk-libelle-fin">
            {(brouillon ?? []).length} pair{(brouillon ?? []).length > 1 ? "s" : ""}
          </span>
        </div>
        <p className="rk-prose text-rk-dim">
          Qui cet agent peut écrire ET réveiller. Le lien est <strong className="text-rk-bright">bidirectionnel</strong> :
          cocher un pair ici ouvre le canal des deux côtés, il apparaîtra chez lui aussi - pas besoin de refaire la manip.
        </p>

        {!brouillon ? (
          <p className="rk-prose">{erreur ? `Lecture impossible : ${erreur}` : "Lecture des pairs…"}</p>
        ) : candidats.length === 0 ? (
          <p className="rk-prose text-rk-dim">Aucun autre agent à connecter pour l'instant.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {candidats.map((c) => {
              const actif = brouillon.includes(c.slug);
              return (
                <button
                  key={c.slug}
                  type="button"
                  data-pair={c.slug}
                  data-actif={actif ? "oui" : "non"}
                  onClick={() => basculer(c.slug)}
                  className={[
                    "border px-2 py-0.5 text-[11px] transition-colors",
                    actif
                      ? "border-rk-rule bg-rk-sel text-rk-bright"
                      : "border-rk-line text-rk-dim hover:text-rk-bright",
                  ].join(" ")}
                >
                  {c.name ?? c.slug}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button type="button" className="rk-btn" disabled={!pairsModifies} onClick={enregistrerPairs}>
            Enregistrer les pairs
          </button>
          {pairsModifies && pairs && (
            <button type="button" className="rk-btn-3" onClick={() => setBrouillon(pairs)}>
              Annuler
            </button>
          )}
          {pairsMsg && <span className="rk-libelle-fin">{pairsMsg}</span>}
          {erreur && <span className="text-[12.5px] text-rk-accent-txt">{erreur}</span>}
        </div>
      </div>
    </div>
  );
}

// CANAUX - les gestes qui manquaient a la promesse de l'ecran d'accueil.
//
// Audit du 22/07 : sur les 48 methodes du moteur, 24 n'avaient aucun
// appelant dans l'interface, et le groupe le plus grave etait celui-ci.
// L'ecran de premier lancement annoncait "joignable depuis Telegram", et
// AUCUN geste ne permettait de creer un canal, d'appairer une conversation
// ni de designer un approbateur. `channel.start` n'etait atteignable que par
// "reconnecter", sur un canal qui existait deja - donc cree hors interface.
// Le moteur repondait, personne ne pouvait le declencher.
//
// Ce panneau cable les cinq verbes qui EXISTENT vraiment cote moteur :
// channel.create, channel.pairing.list, channel.pairing.approve,
// channel.approver.add, channel.approver.list, channel.stop.
//
// DISCORD N'EST PAS ICI, et ce n'est pas un oubli : mesure du 22/07, le
// module Discord existe et est teste a sec, mais il n'est importe NULLE PART
// dans le superviseur, et `createConnector` fabrique un slug `tg:` en dur.
// Offrir un onglet Discord serait promettre un chemin qui n'existe pas.
//
// TROIS HONNETETES TENUES ICI :
// 1. Le jeton ne s'affiche jamais. Il est saisi masque, envoye, et n'est
//    ensuite ni relu ni rendu - le moteur n'en expose que l'empreinte.
// 2. Ce qui n'a pas ete mesure n'est pas affiche. Tant qu'on n'a pas relu
//    l'etat du moteur, on ne montre ni liste vide rassurante ni compteur a
//    zero : on montre qu'on ne sait pas encore.
// 3. Apres chaque action, on RELIT l'etat plutot que de supposer le
//    resultat. Une interface qui affiche ce qu'elle vient de demander finit
//    par afficher ce qui n'a pas eu lieu.

import { useCallback, useEffect, useRef, useState } from "react";
import { agentHost } from "@/lib/agentHost";

interface Allowlist {
  chats?: Array<{ chat_id: number | string; user_id?: number | string; approuve_le?: string }>;
  en_attente?: Array<{ chat_id: number | string; user_id?: number | string; vu_le?: string }>;
  approvers?: Array<number | string>;
}

/**
 * La forme est celle que l'ETAT porte reellement (`ChannelView`), pas une
 * copie approchante : un contrat recopie de memoire finit par diverger, et
 * c'est alors l'ecran qui se tait sans qu'on sache pourquoi.
 */
interface Canal {
  connector: string;
  agent: string;
  running?: boolean;
  down?: boolean;
}

export function ChannelsPanel({
  canaux,
  agents,
  onClose,
  onChanged,
}: {
  canaux: Canal[];
  agents: Array<{ slug: string; name?: string }>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [nom, setNom] = useState("");
  const [agent, setAgent] = useState(agents[0]?.slug ?? "");
  // LE JETON N'ENTRE JAMAIS DANS L'ETAT REACT, et ce n'est pas de la
  // coquetterie : mesure du 22/07 avec le vecteur canaux. Sur un champ
  // controle, React ecrit la valeur comme ATTRIBUT dans le DOM. Le champ
  // s'affichait bien vide, `inputValue` rendait bien "", et pourtant le
  // jeton du bot restait en clair dans le balisage - visible dans
  // l'inspecteur, dans un dump d'arbre d'accessibilite, dans tout ce qui
  // serialise le DOM. Champ NON CONTROLE : on lit sa valeur au moment du
  // geste, on la remet a vide, et rien ne la conserve.
  const refJeton = useRef<HTMLInputElement>(null);
  const [jetonSaisi, setJetonSaisi] = useState(false);
  const [selection, setSelection] = useState<string | null>(canaux[0]?.connector ?? null);
  const [allow, setAllow] = useState<Allowlist | null>(null);
  const [approbateurs, setApprobateurs] = useState<Array<number | string> | null>(null);
  const [nouvelApprobateur, setNouvelApprobateur] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  // Canaux CREES pendant cette session mais pas encore demarres. Ils ne sont
  // dans aucun etat du moteur : `state.channels` ne connait que les canaux
  // VIVANTS, et il n'existe pas de verbe qui liste ceux du disque (verbe
  // manquant signale le 22/07, voir docs/NON-VERIFIE.md). Plutot que de
  // fabriquer une liste, on garde ce qu'on a soi-meme fait - et on le dit.
  const [creesNonDemarres, setCreesNonDemarres] = useState<string[]>([]);

  // On relit TOUJOURS depuis le moteur. `allow` et `approbateurs` restent a
  // null tant qu'aucune lecture n'a abouti : null veut dire "pas mesure",
  // pas "vide". La difference est visible a l'ecran.
  const relire = useCallback(async (slug: string | null) => {
    if (!slug) {
      setAllow(null);
      setApprobateurs(null);
      return;
    }
    try {
      const [a, ap] = await Promise.all([
        agentHost.request<Allowlist>("channel.pairing.list", { connector: slug }),
        agentHost.request<{ approvers: Array<number | string> }>("channel.approver.list", {
          connector: slug,
        }),
      ]);
      setAllow(a ?? {});
      setApprobateurs(ap?.approvers ?? []);
      setErreur(null);
    } catch (e) {
      setAllow(null);
      setApprobateurs(null);
      setErreur(String((e as Error)?.message ?? e));
    }
  }, []);

  useEffect(() => {
    void relire(selection);
  }, [selection, relire]);

  const agir = async (fn: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await fn();
      onChanged();
      await relire(selection);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const creer = () =>
    agir(async () => {
      const jeton = refJeton.current?.value.trim() ?? "";
      const r = await agentHost.request<{ slug: string }>("channel.create", {
        name: nom.trim(),
        agent,
        token: jeton,
      });
      // Le jeton ne survit pas au geste : ni dans l'etat, ni dans le DOM.
      if (refJeton.current) refJeton.current.value = "";
      setJetonSaisi(false);
      setNom("");
      setCreesNonDemarres((l) => (l.includes(r.slug) ? l : [...l, r.slug]));
      setSelection(r.slug);
    });

  // Les listes d'appairage et d'approbateurs vivent dans le connecteur EN
  // MEMOIRE : tant qu'il n'est pas demarre, le moteur repond "connecteur
  // inconnu". Le demarrage est donc un geste a part entiere, pas un detail.
  const demarrer = () =>
    agir(async () => {
      await agentHost.request("channel.start", { connector: selection });
      setCreesNonDemarres((l) => l.filter((s) => s !== selection));
    });

  const approuver = (chatId: number | string, userId?: number | string) =>
    agir(() =>
      agentHost.request("channel.pairing.approve", {
        connector: selection,
        chat_id: chatId,
        user_id: userId,
      })
    );

  const ajouterApprobateur = () =>
    agir(async () => {
      await agentHost.request("channel.approver.add", {
        connector: selection,
        user_id: nouvelApprobateur.trim(),
      });
      setNouvelApprobateur("");
    });

  const arreter = () =>
    agir(async () => {
      await agentHost.request("channel.stop", { connector: selection });
      setSelection(null);
    });

  const champ =
    "rounded-lg border border-[#2a2a2a] bg-[#141414] px-3 py-2 text-[13px] text-rk-bright outline-none focus:border-[#3a3a3a]";
  const bouton =
    "rounded-lg border border-[#333] px-3 py-1.5 text-[12.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:opacity-40";

  const enAttente = allow?.en_attente ?? [];
  const vivants = new Set(canaux.map((c) => c.connector));
  const tous = [...canaux.map((c) => c.connector), ...creesNonDemarres.filter((s) => !vivants.has(s))];
  const selectionVivante = selection !== null && vivants.has(selection);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-8">
      <div className="flex max-h-full w-[560px] flex-col overflow-hidden rounded-[14px] border border-[#232323] bg-[#0f0f0f]">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[15px] font-semibold text-rk-bright">Canaux</span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-6 overflow-y-auto px-6 py-5">
          {/* ---------- creer ---------- */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[13px] font-semibold text-rk-strong">Nouveau canal Telegram</span>
            <p className="text-[12.5px] leading-relaxed text-rk-dim">
              Le jeton du bot est envoyé au moteur puis oublié : il n’est jamais réaffiché, et
              seule son empreinte est conservée.
            </p>
            <div className="flex gap-2">
              <input
                className={`${champ} flex-1`}
                value={nom}
                placeholder="nom-du-canal"
                aria-label="Nom du canal"
                onChange={(e) => setNom(e.target.value)}
              />
              <select
                className={champ}
                value={agent}
                aria-label="Agent joint par ce canal"
                onChange={(e) => setAgent(e.target.value)}
              >
                {agents.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    {a.name ?? a.slug}
                  </option>
                ))}
              </select>
            </div>
            <input
              className={champ}
              type="password"
              ref={refJeton}
              placeholder="jeton du bot"
              aria-label="Jeton du bot"
              autoComplete="off"
              onChange={(e) => setJetonSaisi(e.target.value.trim().length > 0)}
            />
            <button
              type="button"
              className="self-start rounded-lg bg-rk-accent px-[18px] py-2 text-[13px] font-semibold text-rk-accent-fg transition-all hover:bg-rk-accent-hi disabled:opacity-40"
              disabled={!nom.trim() || !jetonSaisi || !agent || occupe}
              onClick={creer}
            >
              {occupe ? "…" : "Créer le canal"}
            </button>
          </div>

          {/* ---------- canaux existants ---------- */}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-rk-strong">Canaux existants</span>
            {tous.length === 0 ? (
              <div className="text-[12.5px] text-rk-ghost">Aucun canal pour l’instant.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {tous.map((slug) => {
                  const c = canaux.find((x) => x.connector === slug);
                  return (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => setSelection(slug)}
                      className={`rounded-lg border px-3 py-1.5 text-[12.5px] transition-colors ${
                        selection === slug
                          ? "border-rk-accent text-rk-bright"
                          : "border-[#333] text-rk-mid hover:text-rk-bright"
                      }`}
                    >
                      {slug}
                      {!c ? " (créé, non démarré)" : c.down ? " (rompu)" : ""}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[12px] leading-relaxed text-rk-ghost">
              Cette liste montre les canaux vivants, plus ceux créés à l’instant. Le moteur
              n’expose aucun verbe pour lister les canaux du disque : après un redémarrage, un
              canal créé et jamais démarré n’apparaîtra pas ici.
            </p>
          </div>

          {selection && !selectionVivante && (
            <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
              <span className="text-[13px] font-semibold text-rk-strong">Canal non démarré</span>
              <p className="text-[12.5px] leading-relaxed text-rk-dim">
                Les conversations et les approbateurs vivent dans la liaison active : tant que ce
                canal n’est pas démarré, le moteur n’a rien à en dire. Le démarrage exige un jeton
                de bot valide et un accès réseau.
              </p>
              <button type="button" className={`${bouton} self-start`} disabled={occupe} onClick={demarrer}>
                {occupe ? "…" : "Démarrer le canal"}
              </button>
            </div>
          )}

          {selection && selectionVivante && (
            <>
              {/* ---------- appairage ---------- */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-rk-strong">
                  Conversations en attente
                </span>
                {allow === null ? (
                  <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
                ) : enAttente.length === 0 ? (
                  <div className="text-[12.5px] text-rk-ghost">
                    Aucune conversation en attente. Écrivez au bot depuis Telegram pour qu’elle
                    apparaisse ici.
                  </div>
                ) : (
                  enAttente.map((d) => (
                    <div
                      key={String(d.chat_id)}
                      className="flex items-center justify-between rounded-lg border border-rk-line-soft px-3 py-2"
                    >
                      <span className="font-mono text-[12.5px] text-rk-mid">
                        chat {String(d.chat_id)}
                      </span>
                      <button
                        type="button"
                        className={bouton}
                        disabled={occupe}
                        onClick={() => approuver(d.chat_id, d.user_id)}
                      >
                        Approuver
                      </button>
                    </div>
                  ))
                )}
                {(allow?.chats?.length ?? 0) > 0 && (
                  <div className="text-[12px] text-rk-ghost">
                    {allow?.chats?.length} conversation(s) déjà approuvée(s).
                  </div>
                )}
              </div>

              {/* ---------- approbateurs ---------- */}
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-rk-strong">Approbateurs</span>
                {approbateurs === null ? (
                  <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
                ) : approbateurs.length === 0 ? (
                  <div className="text-[12.5px] text-rk-ghost">
                    Personne ne peut approuver depuis ce canal.
                  </div>
                ) : (
                  <div className="font-mono text-[12.5px] text-rk-mid">
                    {approbateurs.map(String).join(", ")}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    className={`${champ} flex-1`}
                    value={nouvelApprobateur}
                    placeholder="identifiant utilisateur Telegram"
                    aria-label="Identifiant de l'approbateur"
                    onChange={(e) => setNouvelApprobateur(e.target.value)}
                  />
                  <button
                    type="button"
                    className={bouton}
                    disabled={!nouvelApprobateur.trim() || occupe}
                    onClick={ajouterApprobateur}
                  >
                    Ajouter
                  </button>
                </div>
              </div>

              {/* ---------- arret ---------- */}
              <div className="flex items-center justify-between border-t border-rk-line pt-4">
                <span className="text-[12.5px] text-rk-dim">
                  Arrêter le canal coupe la liaison. La configuration reste sur le disque.
                </span>
                <button type="button" className={bouton} disabled={occupe} onClick={arreter}>
                  Arrêter
                </button>
              </div>
            </>
          )}

          {erreur && <div className="text-[12.5px] text-rk-accent">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}

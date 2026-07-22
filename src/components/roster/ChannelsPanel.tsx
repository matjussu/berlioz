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
// Ce panneau cable les verbes qui EXISTENT vraiment cote moteur :
// channel.create, channel.list, channel.pairing.list, channel.pairing.approve,
// channel.approver.add, channel.approver.list, channel.stop.
//
// La liste des canaux vient du DISQUE (channel.list, ajoute le 22/07) : elle
// survit aux redemarrages. Avant ce verbe, l'ecran ne connaissait que les
// canaux vivants plus une memoire de session, et un canal cree jamais demarre
// disparaissait au redemarrage suivant.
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

// La forme REELLE de channel.pairing.list : celle du stockage du connecteur
// (allowlist.json), avec chats et pending en OBJETS indexes par chat_id -
// verifiee contre sidecar/src/telegram/connector.mjs et le test moteur
// (test-telegram.mjs asserte list.pending[chat_id]). La premiere version de
// ce panneau lisait un tableau `en_attente` qui n'a jamais existe : la
// conversation en attente ne pouvait donc JAMAIS s'afficher. Lecon du 21/07
// re-payee : diff le contrat aux DEUX bouts, pas de forme imaginee.
interface Allowlist {
  chats?: Record<string, { name?: string | null; paired_at?: string }>;
  pending?: Record<
    string,
    { name?: string | null; user_id?: number | string | null; first_seen?: string }
  >;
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

/** Forme rendue par channel.list : la verite du disque, jamais le jeton. */
interface CanalDisque {
  slug: string;
  agent: string | null;
  created: string | null;
  started: boolean;
  unreadable?: boolean;
  error?: string;
}

export function ChannelsPanel({
  canaux,
  agents,
  onClose,
  onChanged,
  onOuvrirAssistant,
}: {
  canaux: Canal[];
  agents: Array<{ slug: string; name?: string }>;
  onClose: () => void;
  onChanged: () => void;
  onOuvrirAssistant: () => void;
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
  // La liste du DISQUE. null = pas encore mesuree : l'ecran le dit, il ne
  // montre ni liste vide rassurante ni souvenir de session.
  const [duDisque, setDuDisque] = useState<CanalDisque[] | null>(null);

  const relireListe = useCallback(async (): Promise<CanalDisque[] | null> => {
    try {
      const l = await agentHost.request<CanalDisque[]>("channel.list", undefined);
      setDuDisque(l ?? []);
      // Sans selection (panneau rouvert : l'etat vivant ne connait que les
      // canaux ayant deja emis un evenement), on selectionne le premier
      // canal du DISQUE plutot que de montrer un panneau sans sections.
      setSelection((prev) => prev ?? l?.[0]?.slug ?? null);
      return l ?? [];
    } catch (e) {
      setDuDisque(null);
      setErreur(String((e as Error)?.message ?? e));
      return null;
    }
  }, []);

  useEffect(() => {
    void relireListe();
  }, [relireListe]);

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

  // Derivations AVANT l'effet qui s'en sert.
  const entree = duDisque?.find((c) => c.slug === selection) ?? null;
  const selectionVivante = entree?.started === true;

  useEffect(() => {
    // Un canal non demarre n'a rien a lire : le moteur repondrait
    // "connecteur inconnu", et l'ecran EXPLIQUE deja cet etat. Lire quand
    // meme affichait cette erreur brute sous l'explication propre.
    if (!selectionVivante) {
      setAllow(null);
      setApprobateurs(null);
      return;
    }
    void relire(selection);
  }, [selection, selectionVivante, relire]);

  const agir = async (fn: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await fn();
      onChanged();
      // Relecture APRES le geste, mais seulement ce qui est lisible : les
      // listes d'appairage n'existent que sur un canal demarre (un canal
      // arrete par le geste vient de cesser d'en avoir).
      const liste = await relireListe();
      if (liste?.find((c) => c.slug === selection)?.started === true) {
        await relire(selection);
      } else {
        setAllow(null);
        setApprobateurs(null);
      }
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
      setSelection(r.slug);
    });

  // Les listes d'appairage et d'approbateurs vivent dans le connecteur EN
  // MEMOIRE : tant qu'il n'est pas demarre, le moteur repond "connecteur
  // inconnu". Le demarrage est donc un geste a part entiere, pas un detail.
  const demarrer = () =>
    agir(() => agentHost.request("channel.start", { connector: selection }));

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

  const enAttente = Object.entries(allow?.pending ?? {}).map(([chatId, v]) => ({
    chat_id: chatId,
    user_id: v?.user_id ?? undefined,
  }));
  const nbApprouves = Object.keys(allow?.chats ?? {}).length;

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
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-semibold text-rk-strong">Nouveau canal Telegram</span>
              {/* Le meme parcours guide que depuis l'accueil, relançable ici. */}
              <button
                type="button"
                onClick={onOuvrirAssistant}
                className="text-[12px] text-rk-ghost underline underline-offset-2 transition-colors hover:text-rk-dim"
              >
                Assistant pas à pas
              </button>
            </div>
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
            {duDisque === null ? (
              <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
            ) : duDisque.length === 0 ? (
              <div className="text-[12.5px] text-rk-ghost">Aucun canal sur le disque.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {duDisque.map((c) => {
                  const live = canaux.find((x) => x.connector === c.slug);
                  return (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => setSelection(c.slug)}
                      className={`rounded-lg border px-3 py-1.5 text-[12.5px] transition-colors ${
                        selection === c.slug
                          ? "border-rk-accent text-rk-bright"
                          : "border-[#333] text-rk-mid hover:text-rk-bright"
                      }`}
                    >
                      {c.slug}
                      {c.unreadable
                        ? " (illisible)"
                        : !c.started
                          ? " (créé, non démarré)"
                          : live?.down
                            ? " (rompu)"
                            : ""}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[12px] leading-relaxed text-rk-ghost">
              Cette liste est lue sur le disque du moteur : elle survit aux redémarrages.
              L’état de chaque canal est celui du moteur au moment de la lecture.
            </p>
          </div>

          {entree?.unreadable && (
            <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
              <span className="text-[13px] font-semibold text-rk-strong">
                Configuration illisible
              </span>
              <p className="text-[12.5px] leading-relaxed text-rk-dim">
                Le fichier de ce canal existe sur le disque mais ne peut pas être lu :{" "}
                <span className="font-mono">{entree.error}</span>. Aucun geste n’est possible
                tant qu’il n’est pas réparé ou supprimé à la main.
              </p>
            </div>
          )}

          {selection && entree && !entree.unreadable && !selectionVivante && (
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
                {nbApprouves > 0 && (
                  <div className="text-[12px] text-rk-ghost">
                    {nbApprouves} conversation(s) déjà approuvée(s).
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

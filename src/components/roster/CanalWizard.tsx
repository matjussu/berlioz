// ASSISTANT CANAL - le parcours qui manquait a la promesse de l'accueil.
//
// L'ecran d'accueil promet "joignable depuis Telegram" ; les verbes et les
// gestes existent tous (lots du 22/07) mais eparpilles. Ce wizard est un
// ASSEMBLAGE lineaire en 3 etapes : jeton, appairage, approbateur - un canal
// VIVANT a la fin. Aucun nouveau verbe hormis channel.info (go Jarvis).
//
// DECISIONS PRODUIT TENUES :
// - Le canal demarre AUTOMATIQUEMENT a l'etape 1 (decision Matteo) - il le
//   faut, l'appairage vit dans le connecteur en memoire - et l'interrupteur
//   d'arret est BIEN VISIBLE au recapitulatif.
// - ABANDON SANS ETAT FANTOME : quitter le wizard avant la fin arrete le
//   canal demarre par lui. La config reste sur disque, visible "cree, non
//   demarre" dans le panneau canaux - jamais un poller qui tourne sans que
//   le parcours ait ete confirme jusqu'au bout.
// - Le jeton ne touche jamais l'etat React (champ non controle, meme lecon
//   que le panneau canaux : React ecrit les valeurs controlees dans le DOM).
// - Le nom du bot est une MESURE (channel.info -> getMe en direct) : si elle
//   echoue, on le dit, on n'affiche pas un nom de memoire.

import { useCallback, useEffect, useRef, useState } from "react";
import { agentHost } from "@/lib/agentHost";

/**
 * Un message d'erreur reseau peut transporter l'URL de l'API Bot - qui
 * contient le JETON. On caviarde par motif avant tout affichage DOM :
 * defense en profondeur, la reformulation cote moteur n'est pas garantie
 * sur tous les chemins d'erreur.
 */
function nettoyerErreur(e: unknown): string {
  return String((e as Error)?.message ?? e).replace(/bot\d+:[\w-]+/g, "bot***");
}

interface Allowlist {
  chats?: Record<string, { name?: string | null; paired_at?: string }>;
  pending?: Record<
    string,
    { name?: string | null; user_id?: number | string | null; first_seen?: string }
  >;
  approvers?: Array<number | string>;
}

export function CanalWizard({
  agents,
  onClose,
  onChanged,
}: {
  agents: { slug: string; name?: string }[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [etape, setEtape] = useState<1 | 2 | 3 | 4>(1);
  const [nom, setNom] = useState("");
  const [agent, setAgent] = useState(agents[0]?.slug ?? "");
  const refJeton = useRef<HTMLInputElement>(null);
  const [jetonSaisi, setJetonSaisi] = useState(false);
  const [slug, setSlug] = useState<string | null>(null);
  const [bot, setBot] = useState<{ username: string | null } | "echec" | null>(null);
  const [allow, setAllow] = useState<Allowlist | null>(null);
  const [nouvelApprobateur, setNouvelApprobateur] = useState("");
  const [demarre, setDemarre] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  // Le recap atteint = parcours CONFIRME : la fermeture n'arrete plus rien.
  const termine = etape === 4;
  // INTENTION DE NETTOYAGE, ref imperative SEPAREE de l'etat React : elle
  // s'arme AVANT l'await du demarrage (lecon transport : la garde s'arme
  // avant l'await, sinon fermer PENDANT le start en vol laisse un poller
  // fantome) et un re-render ne peut pas l'ecraser (une ref derivee du
  // state, reassignee au render, aurait ce trou). Elle se desarme quand le
  // parcours est confirme (recap) ou le canal arrete au geste.
  const refNettoyage = useRef<{ slug: string | null }>({ slug: null });

  const relire = useCallback(async (s: string) => {
    try {
      const a = await agentHost.request<Allowlist>("channel.pairing.list", { connector: s });
      setAllow(a ?? {});
    } catch {
      setAllow(null);
    }
  }, []);

  // Etape 2 : la conversation entrante arrive par la boucle du canal - on
  // RELIT l'etat du moteur a intervalle court, borne a la vie du composant.
  useEffect(() => {
    if (etape !== 2 || !slug) return;
    void relire(slug);
    const t = window.setInterval(() => void relire(slug), 2500);
    return () => window.clearInterval(t);
  }, [etape, slug, relire]);

  // ABANDON SANS ETAT FANTOME. Un seul point de sortie (onClose) : si
  // l'intention de nettoyage est armee, le canal demarre par CE wizard est
  // arrete. La config reste sur disque, visible "cree, non demarre".
  const fermer = () => {
    const s = refNettoyage.current.slug;
    if (s) {
      agentHost.request("channel.stop", { connector: s }).catch((e) => {
        // Swallow ASSUME : le wizard est en train de disparaitre, il n'a
        // plus d'ecran pour porter l'erreur. L'echec reste VISIBLE par la
        // mesure - le panneau canaux relit channel.list et montrera le
        // canal encore demarre. On signale quand meme pour la trace.
        console.error("arret du canal a l'abandon du wizard:", e);
      });
    }
    onChanged();
    onClose();
  };

  const creerEtDemarrer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const jeton = refJeton.current?.value.trim() ?? "";
      const r = await agentHost.request<{ slug: string }>("channel.create", {
        name: nom.trim(),
        agent,
        token: jeton,
      });
      if (refJeton.current) refJeton.current.value = "";
      setJetonSaisi(false);
      setSlug(r.slug);
      // La garde s'arme AVANT l'await du demarrage : fermer pendant le
      // start en vol doit trouver l'intention deja posee. Un stop sur un
      // canal pas encore demarre tombe dans le catch de fermer(), benin.
      refNettoyage.current.slug = r.slug;
      // Demarrage AUTOMATIQUE (decision Matteo) : l'appairage vit dans le
      // connecteur en memoire, l'etape 2 en a besoin.
      await agentHost.request("channel.start", { connector: r.slug });
      setDemarre(true);
      // Nom du bot : une MESURE, jamais un cache. Echec = on le dira.
      try {
        const info = await agentHost.request<{ username: string | null }>("channel.info", {
          connector: r.slug,
        });
        setBot(info);
      } catch {
        setBot("echec");
      }
      setEtape(2);
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const approuver = async (chatId: string, userId?: number | string) => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("channel.pairing.approve", {
        connector: slug,
        chat_id: chatId,
        user_id: userId,
      });
      if (slug) await relire(slug);
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const ajouterApprobateur = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("channel.approver.add", {
        connector: slug,
        user_id: nouvelApprobateur.trim(),
      });
      setNouvelApprobateur("");
      if (slug) await relire(slug);
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const arreter = async () => {
    setOccupe(true);
    try {
      await agentHost.request("channel.stop", { connector: slug });
      setDemarre(false);
      // Arrete au geste : plus rien a nettoyer a la fermeture.
      refNettoyage.current.slug = null;
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const champ =
    "rounded-lg border border-[#2a2a2a] bg-[#141414] px-3 py-2 text-[13px] text-rk-bright outline-none focus:border-[#3a3a3a]";
  const bouton =
    "rounded-lg border border-[#333] px-3 py-1.5 text-[12.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:opacity-40";
  const principal =
    "self-start rounded-lg bg-rk-accent px-[18px] py-2 text-[13px] font-semibold text-rk-accent-fg transition-all hover:bg-rk-accent-hi disabled:opacity-40";

  const enAttente = Object.entries(allow?.pending ?? {});
  const chats = Object.keys(allow?.chats ?? {});
  const approbateurs = (allow?.approvers ?? []).map(String);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-8">
      <div className="flex max-h-full w-[560px] flex-col overflow-hidden rounded-[14px] border border-[#232323] bg-[#0f0f0f]">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <div className="flex items-baseline gap-3">
            <span className="text-[15px] font-semibold text-rk-bright">Canal Telegram</span>
            <span className="text-[12px] text-rk-ghost">
              {termine ? "terminé" : `étape ${etape} sur 3`}
            </span>
          </div>
          <button
            type="button"
            aria-label="Fermer l'assistant"
            onClick={fermer}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
          {etape === 1 && (
            <>
              <span className="text-[13px] font-semibold text-rk-strong">
                1. Le jeton de votre bot
              </span>
              {agents.length === 0 ? (
                <p className="text-[12.5px] leading-relaxed text-rk-dim">
                  Créez d’abord un agent : un canal joint toujours un agent.
                </p>
              ) : (
                <>
                  <p className="text-[12.5px] leading-relaxed text-rk-dim">
                    Créez un bot auprès de{" "}
                    <a
                      href="https://t.me/BotFather"
                      target="_blank"
                      rel="noreferrer"
                      className="text-rk-mid underline underline-offset-2 hover:text-rk-bright"
                    >
                      @BotFather
                    </a>{" "}
                    et collez son jeton. Il est envoyé au moteur puis oublié : jamais réaffiché,
                    seule son empreinte est conservée. Le canal démarre aussitôt.
                  </p>
                  <div className="flex gap-2">
                    <input
                      className={`${champ} w-[170px]`}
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
                    className={principal}
                    disabled={!nom.trim() || !jetonSaisi || !agent || occupe}
                    onClick={creerEtDemarrer}
                  >
                    {occupe ? "…" : "Créer et démarrer le canal"}
                  </button>
                </>
              )}
            </>
          )}

          {etape === 2 && (
            <>
              <span className="text-[13px] font-semibold text-rk-strong">2. Appairage</span>
              <p className="text-[12.5px] leading-relaxed text-rk-dim">
                {bot === "echec"
                  ? "Le nom du bot n’a pas pu être mesuré (le canal répond pourtant) : écrivez à votre bot depuis Telegram."
                  : bot?.username
                    ? `Écrivez un message à @${bot.username} depuis Telegram.`
                    : "Mesure du nom du bot…"}{" "}
                Sa conversation apparaîtra ici, à approuver d’un geste.
              </p>
              {enAttente.length === 0 ? (
                <div className="text-[12.5px] text-rk-ghost">
                  {chats.length > 0
                    ? "Conversation approuvée."
                    : "En attente d’un premier message…"}
                </div>
              ) : (
                enAttente.map(([chatId, v]) => (
                  <div
                    key={chatId}
                    className="flex items-center justify-between rounded-lg border border-rk-line-soft px-3 py-2"
                  >
                    <span className="font-mono text-[12.5px] text-rk-mid">chat {chatId}</span>
                    <button
                      type="button"
                      className={bouton}
                      disabled={occupe}
                      onClick={() => approuver(chatId, v?.user_id ?? undefined)}
                    >
                      Approuver
                    </button>
                  </div>
                ))
              )}
              <button
                type="button"
                className={principal}
                disabled={chats.length === 0 || occupe}
                onClick={() => setEtape(3)}
              >
                Continuer
              </button>
            </>
          )}

          {etape === 3 && (
            <>
              <span className="text-[13px] font-semibold text-rk-strong">3. Approbateurs</span>
              <p className="text-[12.5px] leading-relaxed text-rk-dim">
                Seul un approbateur peut autoriser une action sensible depuis Telegram. Le premier
                appairé l’est déjà.
              </p>
              {approbateurs.length > 0 && (
                <div className="font-mono text-[12.5px] text-rk-mid">
                  {approbateurs.join(", ")}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  className={`${champ} flex-1`}
                  value={nouvelApprobateur}
                  placeholder="identifiant utilisateur Telegram (optionnel)"
                  aria-label="Identifiant de l'approbateur supplémentaire"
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
              <button
                type="button"
                className={principal}
                onClick={() => {
                  // Parcours CONFIRME : le canal vivant est desormais l'etat
                  // voulu, la fermeture n'arrete plus rien.
                  refNettoyage.current.slug = null;
                  setEtape(4);
                }}
              >
                Terminer
              </button>
            </>
          )}

          {termine && (
            <>
              <span className="text-[13px] font-semibold text-rk-strong">Canal vivant</span>
              {/* Etat MESURE, pas un resume de ce qu'on vient de demander. */}
              <div className="flex flex-col gap-1.5 rounded-lg border border-rk-line-soft px-3.5 py-3 text-[12.5px] text-rk-dim">
                <span>
                  {demarre ? "Démarré" : "Arrêté"} · {chats.length} conversation(s) appairée(s) ·{" "}
                  {approbateurs.length} approbateur(s)
                </span>
                {bot !== "echec" && bot?.username && (
                  <span className="font-mono text-[12px] text-rk-ghost">@{bot.username}</span>
                )}
              </div>
              {/* L'interrupteur d'arret, BIEN VISIBLE (decision Matteo) : le
                  demarrage automatique n'est acceptable que si l'arret est a
                  un geste. */}
              {demarre ? (
                <button type="button" className={`${bouton} self-start`} disabled={occupe} onClick={arreter}>
                  Arrêter le canal
                </button>
              ) : (
                <span className="text-[12px] text-rk-ghost">
                  Le canal est arrêté. Relancez-le depuis le panneau Canaux.
                </span>
              )}
              <button type="button" className={principal} onClick={fermer}>
                Fermer
              </button>
            </>
          )}

          {erreur && <div className="text-[12.5px] text-rk-accent">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}

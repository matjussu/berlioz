// CANAUX - une seule surface pour tout le cycle d'un canal Telegram.
//
// FUSION (lot D du chantier Reglages/Canaux, 28/08) : avant, deux composants
// faisaient le meme travail - CanalWizard (parcours guide, modale) et
// ChannelsPanel (panneau reglages). Formulaire de creation, appairage,
// approbateurs, arret : dupliques ; l'interface Allowlist declaree deux fois.
// Tout vit desormais ICI, un seul contrat, une seule surface, atteignable par
// les DEUX portes (accueil + Reglages). Le wizard a disparu.
//
// TROIS CHANGEMENTS DE FOND, hérités des lots A/B/C :
//  - CREATION PAR TAP (lot C, Managed Bots) : quand un bot manager est
//    configure, on ne colle plus de jeton. On choisit un agent, on ouvre un
//    lien Telegram, on confirme, et le canal apparait seul. Le collage manuel
//    reste en SECOURS (manager absent, ou choix avance).
//  - TOUJOURS ALLUME (lot B) : plus de bouton demarrer/arreter, plus d'etat
//    "cree, non demarre". Un canal ecoute des sa creation et au boot. L'arret
//    reste INTERNE (rotation, 409, suppression) - jamais un geste utilisateur.
//  - NOM D'AFFICHAGE EDITABLE (lot A, setMyName). On distingue enfin les TROIS
//    identites qu'on confondait : le nom d'affichage (editable), le @username
//    (fige a vie a la creation), et le slug interne du canal.
//
// DEUX HONNETETES TENUES (inchangees depuis le 22/07) :
//  1. Le jeton (secours manuel) ne s'affiche jamais : saisi masque, envoye,
//     jamais relu ni rendu - champ NON CONTROLE (React ecrit les valeurs
//     controlees comme attribut dans le DOM, meme "vide" y laisse le jeton).
//  2. Ce qui n'a pas ete mesure n'est pas affiche : tant qu'on n'a pas relu
//     l'etat du moteur, ni liste vide rassurante ni compteur a zero.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import { agentsSansCanal } from "@/lib/canaux-agents.mjs";

// La forme REELLE de channel.pairing.list (allowlist du connecteur Telegram :
// chats + pending en OBJETS indexes par chat_id), verifiee contre
// sidecar/src/telegram/connector.mjs. Un seul endroit desormais (avant :
// declaree a l'identique dans CanalWizard ET ici).
interface Allowlist {
  chats?: Record<string, { name?: string | null; paired_at?: string }>;
  pending?: Record<
    string,
    { name?: string | null; user_id?: number | string | null; first_seen?: string }
  >;
  approvers?: Array<number | string>;
}

/** La forme que l'ETAT porte (ChannelView), pas une copie approchante. */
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

interface StatutManager {
  configured: boolean;
  username: string | null;
}

interface Identite {
  username: string | null;
  first_name: string | null;
}

/** Un message d'erreur reseau peut transporter l'URL de l'API Bot - donc le
 *  JETON. On caviarde par motif avant tout affichage DOM (defense en profondeur). */
function nettoyerErreur(e: unknown): string {
  return String((e as Error)?.message ?? e).replace(/bot\d+:[\w-]+/g, "bot***");
}

const champ = "rk-champ";
const bouton = "rk-btn-3";

export function ChannelsPanel({
  agents,
  canaux,
  onClose,
  onChanged,
}: {
  canaux: Canal[];
  agents: Array<{ slug: string; name?: string }>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [duDisque, setDuDisque] = useState<CanalDisque[] | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [manager, setManager] = useState<StatutManager | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  // ---- creation par tap (Managed Bots) ----
  const [agentTap, setAgentTap] = useState(agents[0]?.slug ?? "");
  const [nomAffichageTap, setNomAffichageTap] = useState("");
  const [lienTap, setLienTap] = useState<{ deep_link: string; username: string; slug: string } | null>(null);
  const [attenduSlug, setAttenduSlug] = useState<string | null>(null);

  // ---- creation manuelle (secours : manager absent, ou choix avance) ----
  const [manuelOuvert, setManuelOuvert] = useState(false);
  const [nomManuel, setNomManuel] = useState("");
  const [agentManuel, setAgentManuel] = useState(agents[0]?.slug ?? "");
  const refJeton = useRef<HTMLInputElement>(null);
  const [jetonSaisi, setJetonSaisi] = useState(false);

  // ---- detail d'un canal selectionne ----
  const [allow, setAllow] = useState<Allowlist | null>(null);
  const [approbateurs, setApprobateurs] = useState<Array<number | string> | null>(null);
  const [nouvelApprobateur, setNouvelApprobateur] = useState("");
  const [identite, setIdentite] = useState<Identite | "echec" | null>(null);
  const [editionNom, setEditionNom] = useState<string | null>(null); // null = pas en edition

  // UN BOT PAR AGENT : a la creation, on ne propose que les agents SANS canal
  // (vivant ou sur le disque, echec/illisible compris). Verite : canaux-agents.mjs.
  const agentsLibres = useMemo(
    () => agentsSansCanal(agents, canaux, duDisque ?? []),
    [agents, canaux, duDisque],
  );
  // L'agent choisi qui vient de prendre un canal quitte la liste libre : on se
  // rabat sur le premier encore libre, sinon le select porterait une valeur
  // absente de ses options.
  useEffect(() => {
    if (agentsLibres.length && !agentsLibres.some((a) => a.slug === agentTap)) {
      setAgentTap(agentsLibres[0].slug);
    }
  }, [agentsLibres, agentTap]);
  useEffect(() => {
    if (agentsLibres.length && !agentsLibres.some((a) => a.slug === agentManuel)) {
      setAgentManuel(agentsLibres[0].slug);
    }
  }, [agentsLibres, agentManuel]);

  const relireListe = useCallback(async (): Promise<CanalDisque[] | null> => {
    try {
      const l = await agentHost.request<CanalDisque[]>("channel.list", undefined);
      setDuDisque(l ?? []);
      setSelection((prev) => prev ?? l?.[0]?.slug ?? null);
      return l ?? [];
    } catch (e) {
      setDuDisque(null);
      setErreur(nettoyerErreur(e));
      return null;
    }
  }, []);

  useEffect(() => {
    void relireListe();
    agentHost
      .request<StatutManager>("manager.status", undefined)
      .then((s) => setManager(s ?? { configured: false, username: null }))
      .catch(() => setManager({ configured: false, username: null }));
  }, [relireListe]);

  // Attente d'un canal cree par tap : la liste est relue a intervalle court tant
  // qu'on attend son arrivee, bornee a la vie du composant. Le canal apparait
  // SEUL quand le poller manager l'a cree - on ne le fabrique pas a l'ecran.
  useEffect(() => {
    if (!attenduSlug) return;
    const t = window.setInterval(async () => {
      const l = await relireListe();
      if (l?.some((c) => c.slug === `tg:${attenduSlug}`)) {
        setAttenduSlug(null);
        setLienTap(null);
        setSelection(`tg:${attenduSlug}`);
      }
    }, 2000);
    return () => window.clearInterval(t);
  }, [attenduSlug, relireListe]);

  const entree = duDisque?.find((c) => c.slug === selection) ?? null;
  const selectionVivante = entree?.started === true;

  // Un canal demarre a des listes a lire ; un canal non demarre (echec
  // d'autostart : jeton invalide, reseau) n'a rien a en dire. On relit son
  // identite (nom d'affichage / @username) ET ses listes seulement s'il vit.
  const relireDetail = useCallback(async (slug: string | null) => {
    if (!slug) {
      setAllow(null);
      setApprobateurs(null);
      setIdentite(null);
      return;
    }
    try {
      const [a, ap] = await Promise.all([
        agentHost.request<Allowlist>("channel.pairing.list", { connector: slug }),
        agentHost.request<{ approvers: Array<number | string> }>("channel.approver.list", { connector: slug }),
      ]);
      setAllow(a ?? {});
      setApprobateurs(ap?.approvers ?? []);
      setErreur(null);
    } catch (e) {
      setAllow(null);
      setApprobateurs(null);
      setErreur(nettoyerErreur(e));
    }
    // Identite : une MESURE (channel.info -> getMe en direct), jamais un cache.
    try {
      const info = await agentHost.request<Identite>("channel.info", { connector: slug });
      setIdentite(info);
    } catch {
      setIdentite("echec");
    }
  }, []);

  useEffect(() => {
    setEditionNom(null);
    if (!selectionVivante) {
      setAllow(null);
      setApprobateurs(null);
      setIdentite(null);
      return;
    }
    void relireDetail(selection);
  }, [selection, selectionVivante, relireDetail]);

  const agir = async (fn: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await fn();
      onChanged();
      const liste = await relireListe();
      if (liste?.find((c) => c.slug === selection)?.started === true) {
        await relireDetail(selection);
      } else {
        setAllow(null);
        setApprobateurs(null);
        setIdentite(null);
      }
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const creerParTap = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const r = await agentHost.request<{ deep_link: string; username: string; slug: string }>(
        "channel.createViaManaged",
        { agent: agentTap, displayName: nomAffichageTap.trim() || undefined }
      );
      setLienTap(r);
      setAttenduSlug(r.slug); // on attend que le poller manager cree le canal
      setNomAffichageTap("");
    } catch (e) {
      setErreur(nettoyerErreur(e));
    } finally {
      setOccupe(false);
    }
  };

  const creerManuel = () =>
    agir(async () => {
      const jeton = refJeton.current?.value.trim() ?? "";
      const r = await agentHost.request<{ slug: string }>("channel.create", {
        name: nomManuel.trim(),
        agent: agentManuel,
        token: jeton,
      });
      if (refJeton.current) refJeton.current.value = ""; // le jeton ne survit pas au geste
      setJetonSaisi(false);
      setNomManuel("");
      setSelection(r.slug);
    });

  const approuver = (chatId: number | string, userId?: number | string) =>
    agir(() =>
      agentHost.request("channel.pairing.approve", { connector: selection, chat_id: chatId, user_id: userId })
    );

  const ajouterApprobateur = () =>
    agir(async () => {
      await agentHost.request("channel.approver.add", { connector: selection, user_id: nouvelApprobateur.trim() });
      setNouvelApprobateur("");
    });

  const enregistrerNom = () =>
    agir(async () => {
      const info = await agentHost.request<Identite>("channel.setName", {
        connector: selection,
        name: (editionNom ?? "").trim(),
      });
      setIdentite(info); // la MESURE getMe qui suit, pas le nom demande
      setEditionNom(null);
    });

  const enAttente = Object.entries(allow?.pending ?? {}).map(([chatId, v]) => ({
    chat_id: chatId,
    user_id: v?.user_id ?? undefined,
  }));
  const nbApprouves = Object.keys(allow?.chats ?? {}).length;

  return (
    <div data-surface="canaux" className="absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8">
      <div className="flex max-h-full w-[560px] flex-col overflow-hidden border border-rk-line bg-rk-panel">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">Canaux</span>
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
          {/* ---------- creer un canal ---------- */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Nouveau canal Telegram</span>

            {agents.length === 0 ? (
              <p className="rk-prose">Créez d’abord un agent : un canal joint toujours un agent.</p>
            ) : agentsLibres.length === 0 ? (
              <p className="rk-prose">
                Chaque agent a déjà son canal : un bot par agent. Pour en joindre un
                autre, créez d’abord un nouvel agent.
              </p>
            ) : manager?.configured ? (
              <>
                {/* Creation par TAP (Managed Bots) - le chemin nominal. */}
                <p className="rk-prose">
                  Choisissez l’agent à joindre, ouvrez le lien dans Telegram et confirmez.
                </p>
                <div className="flex gap-2">
                  <select
                    className={`${champ} flex-1`}
                    value={agentTap}
                    aria-label="Agent joint par ce canal"
                    onChange={(e) => setAgentTap(e.target.value)}
                  >
                    {agentsLibres.map((a) => (
                      <option key={a.slug} value={a.slug}>
                        {a.name ?? a.slug}
                      </option>
                    ))}
                  </select>
                  <input
                    className={`${champ} w-[190px]`}
                    value={nomAffichageTap}
                    placeholder="nom d'affichage (optionnel)"
                    aria-label="Nom d'affichage du bot"
                    onChange={(e) => setNomAffichageTap(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="self-start rk-btn"
                  disabled={!agentTap || occupe || Boolean(lienTap)}
                  onClick={creerParTap}
                >
                  {occupe ? "…" : "Créer le canal"}
                </button>

                {lienTap && (
                  <div className="flex flex-col gap-2 border border-rk-line-soft px-3.5 py-3">
                    <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                      Confirmez dans Telegram
                    </span>
                    <p className="rk-prose">
                      Ouvrez ce lien et confirmez la création. Le canal apparaîtra ci-dessous dès que
                      c’est fait.
                    </p>
                    <a
                      href={lienTap.deep_link}
                      target="_blank"
                      rel="noreferrer"
                      className="self-start text-rk-mid underline underline-offset-2 hover:text-rk-bright"
                    >
                      Ouvrir dans Telegram
                    </a>
                    <span className="text-[12px] text-rk-ghost">
                      @{lienTap.username} — ce nom d’utilisateur est figé à vie. En attente de votre
                      confirmation…
                    </span>
                    <button
                      type="button"
                      className={`${bouton} self-start`}
                      onClick={() => {
                        setLienTap(null);
                        setAttenduSlug(null);
                      }}
                    >
                      Annuler
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setManuelOuvert((v) => !v)}
                  className="self-start text-[12px] text-rk-ghost underline underline-offset-2 transition-colors hover:text-rk-dim"
                >
                  {manuelOuvert ? "masquer le collage manuel" : "ou coller un jeton manuellement"}
                </button>
              </>
            ) : (
              <p className="rk-prose">
                Pour créer un canal d’un simple tap Telegram, configurez un bot manager (son jeton dans
                <span className=""> manager/token</span>, mode gestion activé). En attendant, collez un
                jeton de bot manuellement ci-dessous.
              </p>
            )}

            {/* Collage manuel : secours (manager absent) ou repli avance. */}
            {agentsLibres.length > 0 && (!manager?.configured || manuelOuvert) && (
              <div className="flex flex-col gap-2.5 border-t border-rk-line-soft pt-3">
                <p className="rk-prose">
                  Le jeton du bot est envoyé au moteur puis oublié : jamais réaffiché, seule son
                  empreinte est conservée. Le canal démarre aussitôt.
                </p>
                <div className="flex gap-2">
                  <input
                    className={`${champ} flex-1`}
                    value={nomManuel}
                    placeholder="nom-du-canal"
                    aria-label="Nom du canal"
                    onChange={(e) => setNomManuel(e.target.value)}
                  />
                  <select
                    className={champ}
                    value={agentManuel}
                    aria-label="Agent joint par ce canal"
                    onChange={(e) => setAgentManuel(e.target.value)}
                  >
                    {agentsLibres.map((a) => (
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
                  className="self-start rk-btn"
                  disabled={!nomManuel.trim() || !jetonSaisi || !agentManuel || occupe}
                  onClick={creerManuel}
                >
                  {occupe ? "…" : "Créer le canal"}
                </button>
              </div>
            )}
          </div>

          {/* ---------- canaux existants ---------- */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Canaux existants</span>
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
                      className={` border px-3 py-1.5 text-[12.5px] transition-colors ${
                        selection === c.slug
                          ? "border-rk-rule bg-rk-sel text-rk-bright"
                          : "border-rk-line text-rk-mid hover:text-rk-bright"
                      }`}
                    >
                      {c.slug}
                      {c.unreadable
                        ? " (illisible)"
                        : !c.started
                          ? " (démarrage échoué)"
                          : live?.down
                            ? " (rompu)"
                            : ""}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {entree?.unreadable && (
            <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                Configuration illisible
              </span>
              <p className="rk-prose">
                Le fichier de ce canal existe sur le disque mais ne peut pas être lu :{" "}
                <span className="">{entree.error}</span>. Aucun geste n’est possible tant qu’il n’est
                pas réparé ou supprimé à la main.
              </p>
            </div>
          )}

          {selection && entree && !entree.unreadable && !selectionVivante && (
            <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
                Canal injoignable
              </span>
              <p className="rk-prose">
                Ce canal existe sur le disque mais sa liaison n’a pas pu s’ouvrir (jeton invalide ou
                réseau). Le moteur retente à chaque démarrage ; il n’y a rien à relancer à la main.
              </p>
            </div>
          )}

          {selection && selectionVivante && (
            <>
              {/* ---------- identite : 3 noms a ne pas confondre ---------- */}
              <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Identité</span>
                {identite === null ? (
                  <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
                ) : identite === "echec" ? (
                  <div className="text-[12.5px] text-rk-ghost">
                    Le nom du bot n’a pas pu être mesuré (le canal répond pourtant).
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 text-[12.5px]">
                    <div className="flex items-center gap-2">
                      <span className="w-[130px] text-rk-ghost">Nom d’affichage</span>
                      {editionNom === null ? (
                        <>
                          <span className="text-rk-mid">{identite.first_name ?? "—"}</span>
                          <button
                            type="button"
                            className="text-[12px] text-rk-ghost underline underline-offset-2 hover:text-rk-dim"
                            onClick={() => setEditionNom(identite.first_name ?? "")}
                          >
                            éditer
                          </button>
                        </>
                      ) : (
                        <>
                          <input
                            className={`${champ} flex-1`}
                            value={editionNom}
                            aria-label="Nouveau nom d'affichage"
                            onChange={(e) => setEditionNom(e.target.value)}
                          />
                          <button
                            type="button"
                            className={bouton}
                            disabled={!editionNom.trim() || occupe}
                            onClick={enregistrerNom}
                          >
                            Enregistrer
                          </button>
                          <button
                            type="button"
                            className="text-[12px] text-rk-ghost hover:text-rk-dim"
                            onClick={() => setEditionNom(null)}
                          >
                            annuler
                          </button>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-[130px] text-rk-ghost">@username</span>
                      <span className="text-rk-mid">{identite.username ? `@${identite.username}` : "—"}</span>
                      <span className="text-[12px] text-rk-faint">figé à vie</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-[130px] text-rk-ghost">Nom interne</span>
                      <span className="text-rk-mid">{selection}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* ---------- appairage ---------- */}
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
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
                      className="flex items-center justify-between border border-rk-line-soft px-3 py-2"
                    >
                      <span className=" text-[12.5px] text-rk-mid">chat {String(d.chat_id)}</span>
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
                  <div className="text-[12px] text-rk-ghost">{nbApprouves} conversation(s) déjà approuvée(s).</div>
                )}
              </div>

              {/* ---------- approbateurs ---------- */}
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Approbateurs</span>
                {approbateurs === null ? (
                  <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
                ) : approbateurs.length === 0 ? (
                  <div className="text-[12.5px] text-rk-ghost">Personne ne peut approuver depuis ce canal.</div>
                ) : (
                  <div className=" text-[12.5px] text-rk-mid">{approbateurs.map(String).join(", ")}</div>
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
            </>
          )}

          {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}

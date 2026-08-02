// TABLEAU DE BORD PROJET (design 4a). Tout vient de project.digest /
// project.unclassified : ordres du bus, approbations du hub, activite git
// LOCALE, assets attaches. Rien n'est saisi a la main, rien n'est deduit d'un
// chiffre qu'on n'a pas.
//
// Volontairement ABSENTS parce que le moteur ne les expose pas (arbitrage
// Jarvis 21/07) : etat de CI et derniere mise en production. Un feu vert
// invente serait le pire cas. Ils reviendront avec le niveau 2 de la spec
// (jeton optionnel) - en attendant, pas d'emplacement vide qui reclame.

import { useState } from "react";
import type { AgentStatus, Blocker, ProjectDigest, Unclassified, Rejets } from "@/lib/agentHost";
import { agentHost } from "@/lib/agentHost";
import { formatClock, formatRelative } from "@/lib/format";
import { estClos, estOuvert } from "@/lib/etat-ordre.mjs";
import { AssetCard } from "./AssetCard";

const CHAMP =
  " border border-rk-line bg-rk-field px-3 py-1.5 text-[12.5px] text-rk-bright outline-none focus:border-rk-line";

/**
 * Geste "attacher un asset". La case "importe (avant Berlioz)" pose
 * l'etiquette de provenance ; le defaut (natif) appartient au moteur, on
 * n'envoie la provenance QUE sur demande explicite - meme discipline que
 * l'activation des rituels (un defaut duplique cote ecran rendrait le
 * levier de falsification aveugle).
 */
function AttachAssetForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [chemin, setChemin] = useState("");
  const [label, setLabel] = useState("");
  const [importe, setImporte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const choisirFichier = async () => {
    setErreur(null);
    try {
      // Import DYNAMIQUE : le module n'a aucun sens en mode navigateur.
      const { open } = await import("@tauri-apps/plugin-dialog");
      const choix = await open({ multiple: false, title: "Fichier à attacher au projet" });
      if (typeof choix === "string") setChemin(choix);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    }
  };

  const attacher = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("project.asset.attach", {
        slug,
        source: chemin.trim(),
        label: label.trim() || undefined,
        provenance: importe ? "importee" : undefined,
      });
      setChemin("");
      setLabel("");
      setImporte(false);
      onDone();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {/* LE CHAMP DE CHEMIN EST REMPLACE PAR UN SELECTEUR.
            Il existait parce que le moteur avait besoin qu'on lui dise ou
            regarder ; taper un chemin absolu a la main est un geste qu'aucun
            utilisateur ne reussit du premier coup, et une faute de frappe y
            produit un "asset introuvable" qui ressemble a un defaut du
            produit. Le chemin choisi reste AFFICHE, en lecture seule : on
            doit pouvoir verifier ce qu'on est en train d'attacher. */}
        <button
          type="button"
          className="rk-btn-3 flex-none"
          onClick={choisirFichier}
          aria-label="Choisir le fichier à attacher"
        >
          Choisir un fichier
        </button>
        <span
          className="min-w-0 flex-1 truncate text-[12px] text-rk-dim"
          data-chemin-asset={chemin || undefined}
          title={chemin || undefined}
        >
          {chemin || "aucun fichier choisi"}
        </span>
        <input
          className={`${CHAMP} w-[180px]`}
          value={label}
          placeholder="libellé"
          aria-label="Libellé de l'asset"
          onChange={(e) => setLabel(e.target.value)}
        />
        <label className="flex items-center gap-1.5 text-[12px] text-rk-dim">
          <input
            type="checkbox"
            checked={importe}
            aria-label="Asset importé d'avant Berlioz"
            onChange={(e) => setImporte(e.target.checked)}
          />
          importé (avant Berlioz)
        </label>
        <button
          type="button"
          className="rk-btn-3"
          disabled={!chemin.trim() || occupe}
          onClick={attacher}
        >
          {occupe ? "…" : "Attacher"}
        </button>
      </div>
      {erreur && <div className="text-[12px] text-rk-accent-txt">{erreur}</div>}
    </div>
  );
}

/** Geste "consigner une decision" - meme discipline de provenance. */
function DecisionForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [titre, setTitre] = useState("");
  const [raison, setRaison] = useState("");
  const [importe, setImporte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const consigner = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("project.decision", {
        slug,
        title: titre.trim(),
        rationale: raison.trim() || undefined,
        by: "ui",
        provenance: importe ? "importee" : undefined,
      });
      setTitre("");
      setRaison("");
      setImporte(false);
      onDone();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          className={`${CHAMP} flex-1`}
          value={titre}
          placeholder="décision (titre)"
          aria-label="Titre de la décision"
          onChange={(e) => setTitre(e.target.value)}
        />
        <input
          className={`${CHAMP} flex-1`}
          value={raison}
          placeholder="pourquoi (optionnel)"
          aria-label="Justification de la décision"
          onChange={(e) => setRaison(e.target.value)}
        />
        <label className="flex items-center gap-1.5 text-[12px] text-rk-dim">
          <input
            type="checkbox"
            checked={importe}
            aria-label="Décision importée d'avant Berlioz"
            onChange={(e) => setImporte(e.target.checked)}
          />
          importée (avant Berlioz)
        </label>
        <button
          type="button"
          className="rk-btn-3"
          disabled={!titre.trim() || occupe}
          onClick={consigner}
        >
          {occupe ? "…" : "Consigner"}
        </button>
      </div>
      {erreur && <div className="text-[12px] text-rk-accent-txt">{erreur}</div>}
    </div>
  );
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * VOCABULAIRE DES LIENS CONNUS - source unique, partagee avec le telephone.
 *
 * Le modele ne contraint AUCUNE cle (`model.mjs:76` fusionne ce qu'on lui
 * donne), donc ce vocabulaire nomme proprement ce qu'on sait nommer et ne
 * refuse rien. Une cle inconnue est rendue TELLE QUELLE, jamais jetee : la
 * filtrer ferait disparaitre une donnee deja saisie, ce qui est pire que de
 * l'afficher sans libelle. Meme doctrine que « Non classe » et « Non
 * rattache » - ce qu'on ne sait pas ranger reste visible.
 *
 * `depot` n'y figure PAS : le lien du depot est DERIVE du remote git
 * (`repoWebUrl`) et vit dans le pouls. L'ajouter ici en ferait un champ
 * saisissable qui doublonnerait un calcul juste.
 */
const LIENS_CONNUS: Record<string, string> = {
  prod: "Site en production",
  site: "Site en production",
  backend: "Backend",
  api: "API",
  docs: "Documentation",
};

/**
 * AUCUN ETAT N'EST AFFICHE A COTE D'UN LIEN, et c'est une regle, pas un
 * oubli. L'arbitrage du 21/07 (en-tete de ce fichier) interdit l'etat de CI et
 * la derniere mise en production parce que le moteur ne les mesure pas. La
 * pente de ce lot etait d'ajouter une pastille « en ligne » ; elle reviendrait
 * aussi par une couleur ou par le mot « actif ».
 *
 * Un lien que l'utilisateur a donne est honnete : on ne pretend rien sur ce
 * qu'il y a au bout. Un voyant vert, lui, affirme une mesure qu'on n'a pas
 * faite.
 */
function libelleLien(cle: string): string {
  return LIENS_CONNUS[cle.toLowerCase()] ?? cle;
}

/** URL navigable d'un remote git (ssh ou https), ou null si non reconnu. */
function repoWebUrl(remote: string | null | undefined): string | null {
  if (!remote) return null;
  const ssh = remote.match(/^git@([^:]+):(.+?)(?:\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  if (/^https?:\/\//.test(remote)) return remote.replace(/\.git$/, "");
  return null;
}

/**
 * Point de rang : un carre d'encre, plus une pastille teintee par agent.
 *
 * La couleur par agent disait "cette ligne appartient au turquoise", ce qui
 * suppose d'avoir appris la convention. Elle est remplacee, la ou l'agent
 * compte vraiment, par son avatar - reconnaissable sans convention. Partout
 * ailleurs le point redevient ce qu'il est : une puce de liste.
 */
function Puce({ size = 7 }: { size?: number }) {
  return <span className="flex-none bg-rk-dim" style={{ width: size, height: size }} />;
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3.5 flex items-center gap-2.5">
        <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">{title}</span>
        {count !== undefined && count > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center bg-rk-accent px-[5px] text-[11px] font-bold text-rk-accent-fg">
            {count}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * Les trois motifs, dits en francais et distingues a l'ecran. Le dernier accuse
 * le MOTEUR et non le producteur : le retour etait rattachable, il a ete perdu
 * a la lecture. Le fondre avec les deux autres effacerait cette difference.
 */
const LIBELLE_MOTIF: Record<string, string> = {
  "sans-identifiant": "sans identifiant",
  "retour-orphelin": "ordre inconnu",
  "retour-hors-ordre": "lu avant son ordre",
};

export function ProjectDashboard({
  slug,
  digest,
  unclassified,
  rejets,
  agents,
  onDecide,
  onOpenAgent,
  onRefresh,
}: {
  slug: string;
  digest: ProjectDigest | null;
  unclassified: Unclassified | null;
  rejets: Rejets | null;
  agents: Record<string, AgentStatus>;
  onDecide: (approvalId: string, decision: "approved" | "denied") => void;
  onOpenAgent: (slug: string) => void;
  onRefresh: () => void;
}) {
  // Un agent absent du registre n'est pas "rien" : son nom n'a pas ete
  // mesure. Le libelle le dit en toutes lettres plutot qu'en tiret.
  const nameOf = (a?: string) => (a && agents[a]?.name) || a || "non mesuré";

  if (!digest) {
    return (
      <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[52px] flex-none items-center border-b border-rk-line bg-rk-header px-12">
          <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">{slug}</span>
        </div>
        <div className="rk-fade flex flex-1 items-center justify-center text-[13px] text-rk-faint">
          Lecture du tableau de bord…
        </div>
      </main>
    );
  }

  const now = Date.now();
  // LE PREDICAT EST REUTILISE, PAS REDIT (src/lib/etat-ordre.mjs).
  //
  // Cette ligne faisait `o.status !== "done"` et ignorait `clos` : le bureau
  // affichait « 2 ouvertes » quand le telephone affichait « 1 ouverte », sur
  // les memes donnees, pendant douze heures. Le telephone avait ete corrige a
  // la PR 11, pas cette surface - parce que chaque endroit redisait le
  // predicat au lieu de l'appeler, et que corriger l'un ne signale pas les
  // autres.
  const open = digest.orders.filter(estOuvert).length;
  const clos = digest.orders.filter(estClos).length;
  const doneThisWeek = digest.orders.filter(
    (o) => o.done_at && now - new Date(o.done_at).getTime() < WEEK_MS,
  ).length;
  const involved = new Set(digest.orders.map((o) => o.to)).size;
  const repo = digest.repos.find((r) => r.available);
  const web = repoWebUrl(repo?.remote);

  // Activite recente : commits git locaux + decisions d'approbation reelles.
  const commits = digest.repos
    .filter((r) => r.available)
    .flatMap((r) => (r.commits ?? []).map((c) => ({ ...c, repo: r.path })));
  const decisions = digest.approvals.recent ?? [];

  return (
    <main data-surface="tableau-bord-projet" className="flex min-w-0 flex-1 flex-col">
      {/* Pouls du projet */}
      <div className="flex h-[52px] flex-none items-center justify-between border-b border-rk-line bg-rk-header px-12">
        <div className="flex items-baseline gap-2.5">
          <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">
            {digest.project?.name ?? slug}
          </span>
          <span className="text-[12px] text-rk-ghost">
            {involved > 0 ? `${involved} agent${involved > 1 ? "s" : ""} impliqué${involved > 1 ? "s" : ""}` : "aucun agent impliqué"}
          </span>
        </div>
        {/* LES COMPTEURS PORTENT UNE MARQUE. Sans elle, l'accord entre cette
            surface et le telephone n'est pas MESURABLE : on ne pourrait
            comparer que deux lectures du meme digest, c'est-a-dire la donnee
            avec elle-meme - et ca resterait vert le jour ou une des deux
            surfaces la lit de travers, qui est exactement le defaut du
            01/08. La marque est ce qui rend la contradiction visible a un
            instrument. */}
        <div className="flex items-center text-[12px] text-rk-dim">
          <span className="flex items-baseline gap-1.5" data-compteur="ouvertes">
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{open}</span>
            ouvertes
          </span>
          <span
            className="ml-4 flex items-baseline gap-1.5 border-l border-rk-line pl-4"
            data-compteur="livrees"
          >
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{doneThisWeek}</span>
            livrées cette sem.
          </span>
          <span
            className="ml-4 flex items-baseline gap-1.5 border-l border-rk-line pl-4"
            data-compteur="clos"
          >
            <span className="text-[14px] font-semibold tabular-nums text-rk-bright">{clos}</span>
            clos
          </span>
          {repo?.branch && (
            <span className="ml-4 flex items-center gap-2 border-l border-rk-line pl-4">
              <span className=" text-[11.5px] text-rk-mid">{repo.branch}</span>
              {repo.clean === false && (
                <span className="text-rk-accent-txt">{repo.dirty_files} modifié(s)</span>
              )}
            </span>
          )}
          {web && (
            <a
              href={web}
              target="_blank"
              rel="noreferrer"
              className="ml-4 border-l border-rk-line pl-4 text-rk-dim transition-colors hover:text-rk-accent-txt"
            >
              Dépôt ↗
            </a>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-12 pt-7 pb-6">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-8">
          {/* En attente de vous */}
          {digest.blockers.length > 0 && (
            <Section title="En attente de vous" count={digest.blockers.length}>
              <div className="flex flex-col border border-rk-warn-line border-l-2 border-l-rk-accent bg-rk-warn-bg">
                {digest.blockers.map((b: Blocker, i) => (
                  <div
                    key={`${b.kind}-${b.approval_id ?? b.order_id ?? i}`}
                    className="flex items-center gap-3 border-b border-rk-warn-line px-[18px] py-3.5 last:border-b-0"
                  >
                    <Puce />
                    <span className="w-[52px] flex-none truncate text-[12px] font-semibold text-rk-dim">
                      {nameOf(b.agent)}
                    </span>
                    <span className="flex-1 text-[13.5px] text-rk-strong">{b.title}</span>
                    <span className="flex-none text-[12px] text-rk-faint">
                      {formatRelative(b.since)}
                    </span>
                    {b.kind === "approbation-en-attente" && b.approval_id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "approved")}
                          className="rk-btn rk-btn-mini flex-none"
                        >
                          Autoriser
                        </button>
                        <button
                          type="button"
                          onClick={() => onDecide(b.approval_id!, "denied")}
                          className="flex-none border border-rk-line px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-rk-line hover:text-rk-bright"
                        >
                          Refuser
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenAgent(b.agent)}
                        className="flex-none border border-rk-line px-3.5 py-[5px] text-[12px] font-medium text-rk-mid transition-colors hover:border-rk-line hover:text-rk-bright"
                      >
                        Répondre
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Prevu + Activite recente */}
          <div className="grid grid-cols-[1fr_380px] gap-14">
            <Section title="Prévu">
              {digest.prevu.length === 0 ? (
                <p className="text-[13px] text-rk-faint">Rien de prévu.</p>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {digest.prevu.map((p, i) => {
                    // Date affichee UNIQUEMENT si l'ordre porte une vraie
                    // echeance. Pas d'echeance inventee pour faire joli.
                    const order = p.order_id
                      ? digest.orders.find((o) => o.order_id === p.order_id)
                      : null;
                    const deadline = order?.deadline ?? null;
                    return (
                      <div key={p.order_id ?? p.id ?? i} className="flex items-center gap-3.5">
                        <span className="w-[58px] flex-none text-[11px] text-rk-dim">
                          {deadline
                            ? new Date(deadline).toLocaleDateString("fr-FR", {
                                weekday: "short",
                                day: "numeric",
                              })
                            : ""}
                        </span>
                        <Puce size={6} />
                        <span className="flex-1 text-[13.5px] text-rk-strong">{p.title}</span>
                        <span className="text-[12px] text-rk-ghost">
                          {p.agent ? nameOf(p.agent) : "sans agent"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Section>

            <div className="border-l border-rk-line-faint pl-7">
              <div className="mb-3 text-[12.5px] font-semibold text-rk-dim">Activité récente</div>
              {commits.length === 0 && decisions.length === 0 ? (
                <p className="text-[12px] text-rk-faint">Aucune activité lisible.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {decisions.slice(0, 3).map((d) => (
                    <div key={d.approval_id} className="flex items-center gap-2.5">
                      <span className="w-11 flex-none text-[10.5px] text-rk-ghost">
                        {formatClock(d.decided_at)}
                      </span>
                      <Puce size={4} />
                      <span className="flex-1 truncate text-[12px] text-rk-dim">
                        {d.by === "ui" ? "Vous" : d.by} · {d.decision === "approved" ? "autorisé" : "refusé"} · {d.title}
                      </span>
                    </div>
                  ))}
                  {commits.slice(0, 6).map((c) => (
                    <div key={c.sha} className="flex items-center gap-2.5">
                      <span className="w-11 flex-none text-[10.5px] text-rk-ghost">
                        {formatClock(c.at)}
                      </span>
                      <Puce size={4} />
                      <span className="flex-1 truncate text-[12px] text-rk-dim">
                        {c.author} · {c.sha} · {c.subject}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Assets - le geste d'attache est TOUJOURS present : une section
              qui n'apparait qu'avec des assets rendrait le premier attach
              inatteignable (motif de l'ecran 2d). L'avant-Roster importe est
              GROUPE A PART : il ne se fond jamais dans le natif. */}
          <Section title="Assets" count={digest.assets.length}>
            <div className="flex flex-col gap-4">
              <AttachAssetForm slug={slug} onDone={onRefresh} />
              {digest.assets.filter((a) => a.provenance !== "importee").length > 0 && (
                <div className="grid grid-cols-4 gap-4">
                  {digest.assets
                    .filter((a) => a.provenance !== "importee")
                    .map((a) => (
                      <AssetCard
                        key={a.path}
                        projectSlug={slug}
                        asset={a}
                        agentName={nameOf(a.agent ?? undefined)}
                      />
                    ))}
                </div>
              )}
              {digest.assets.some((a) => a.provenance === "importee") && (
                <div>
                  <div className="mb-2 text-[12px] font-semibold tracking-[0.03em] text-rk-ghost">
                    Avant Berlioz (importé)
                  </div>
                  <div className="grid grid-cols-4 gap-4">
                    {digest.assets
                      .filter((a) => a.provenance === "importee")
                      .map((a) => (
                        <AssetCard
                          key={a.path}
                          projectSlug={slug}
                          asset={a}
                          agentName="importé"
                        />
                      ))}
                  </div>
                </div>
              )}
            </div>
          </Section>

          {/* LIENS EXTERNES SAISIS. La section n'apparait qu'avec des liens :
              il n'existe aucun geste de saisie sur cette surface, donc une
              section vide serait une invitation sans porte. Le lien du depot
              n'est pas ici - il est derive du remote git et vit dans le pouls,
              en haut. */}
          {Object.keys(digest.links ?? {}).length > 0 && (
            <Section title="Liens du projet" count={Object.keys(digest.links ?? {}).length}>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {Object.entries(digest.links ?? {})
                  // Une cle sans valeur ne produit PAS de lien : elle mènerait
                  // nulle part, et un lien mort se lit comme un defaut du
                  // produit. On la garde visible, sans ancre.
                  .map(([cle, url]) =>
                    url ? (
                      <a
                        key={cle}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[13px] text-rk-mid transition-colors hover:text-rk-accent-txt"
                      >
                        {libelleLien(cle)} ↗
                      </a>
                    ) : (
                      <span key={cle} className="text-[13px] text-rk-faint">
                        {libelleLien(cle)} · sans adresse
                      </span>
                    ),
                  )}
              </div>
            </Section>
          )}

          {/* LES ARBITRAGES DE CE PROJET - les questions qui attendent encore,
              a distinguer des decisions consignees juste en dessous : ce sont
              les deux etats du meme objet, et les separer a l'ecran est ce qui
              rend la difference lisible. Cette surface FILTRE sur l'attribut
              projet : un arbitrage sans projet n'y est pas, et c'est l'accueil
              qui garantit qu'il reste visible. */}
          {(digest.arbitrages ?? []).length > 0 && (
            <Section title="Arbitrages en attente" count={(digest.arbitrages ?? []).length}>
              <div className="flex flex-col">
                {(digest.arbitrages ?? []).map((a) => (
                  <div
                    key={a.id}
                    data-arbitrage={a.id}
                    className="flex items-baseline gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <span className="w-[130px] flex-none text-[10.5px] text-rk-ghost">
                      {formatRelative(a.cree_le)}
                      {a.bloquant ? " · bloque" : ""}
                    </span>
                    <span className="flex-1 text-[13px] text-rk-mid">
                      {a.question}
                      <span className="mt-1 block text-[11.5px] leading-relaxed text-rk-ghost">
                        {a.agent} recommande : {a.recommandation}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Decisions de PROJET - distinctes des decisions d'approbation du
              hub (Activite recente) : deux natures, jamais fondues. Le
              fichier decisions.jsonl avait un ecrivain et zero lecteur
              jusqu'au 22/07 : consigner ecrivait dans le vide. */}
          <Section title="Décisions de projet" count={(digest.decisions ?? []).length}>
            <div className="flex flex-col gap-3">
              <DecisionForm slug={slug} onDone={onRefresh} />
              {(digest.decisions ?? []).length === 0 ? (
                <p className="text-[12px] text-rk-faint">Aucune décision consignée.</p>
              ) : (
                <div className="flex flex-col">
                  {[...(digest.decisions ?? [])].reverse().map((d) => (
                    <div
                      key={d.id}
                      className="flex items-baseline gap-3 border-t border-rk-line-faint py-2.5"
                    >
                      <span className="w-[130px] flex-none text-[10.5px] text-rk-ghost">
                        {formatClock(d.at)}
                      </span>
                      <span className="flex-1 text-[13px] text-rk-mid">
                        {d.title}
                        {d.rationale && (
                          <span className="text-rk-dim"> · {d.rationale}</span>
                        )}
                      </span>
                      {d.provenance === "importee" && (
                        <span className="flex-none border border-rk-line px-1.5 py-[1px] text-[10.5px] text-rk-ghost">
                          importée · avant Berlioz
                        </span>
                      )}
                      <span className="flex-none text-[11.5px] text-rk-ghost">
                        {d.by === "ui" ? "vous" : d.by}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Section>

          {/* Non classe : des ORDRES orphelins (ce que le moteur expose),
              visibles et jamais absorbes dans un projet par devinette. */}
          {unclassified && unclassified.count > 0 && (
            <div className="pb-6">
              <div className="mb-3 flex items-baseline gap-2.5">
                <span className="text-[13px] font-semibold text-rk-dim">Non classé</span>
                <span className="text-[12px] text-rk-ghost">sans projet rattaché</span>
              </div>
              <div className="flex flex-col">
                {unclassified.orders.map((o) => (
                  <div
                    key={o.order_id}
                    className="flex items-center gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <Puce size={6} />
                    <span className="flex-1 truncate text-[13px] text-rk-mid">
                      {o.title} · {nameOf(o.to)} · {formatRelative(o.dispatched_at)}
                    </span>
                  </div>
                ))}
              </div>
              {unclassified.hint && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-rk-ghost">
                  {unclassified.hint}
                </p>
              )}
            </div>
          )}

          {/* CE QUE L'AGREGATION A JETE. Bloc SEPARE de « Non classe », et pas
              une ligne de plus dedans : au-dessus ce sont des ordres mal ranges,
              ici des enveloppes qui n'ont pas d'ordre du tout. Les fondre dirait
              que c'est le meme probleme.

              Jusqu'au 01/08 ces enveloppes disparaissaient en silence sur deux
              `continue`. Le cas grave est un order-blocked orphelin : une raison
              de blocage qui n'existait pour personne. */}
          {rejets && rejets.count > 0 && (
            <div className="pb-6">
              <div className="mb-3 flex items-baseline gap-2.5">
                <span className="text-[13px] font-semibold text-rk-dim">Non rattaché</span>
                <span className="text-[12px] text-rk-ghost">
                  {rejets.count} enveloppe{rejets.count > 1 ? "s" : ""} qu'aucun ordre ne réclame
                </span>
              </div>
              <div className="flex flex-col">
                {rejets.rejets.map((r) => (
                  <div
                    key={r.at + r.type + (r.order_id ?? "")}
                    className="flex items-start gap-3 border-t border-rk-line-faint py-2.5"
                  >
                    <Puce size={6} />
                    <span className="flex-1 text-[13px] text-rk-mid">
                      <span className="rk-libelle-fin">{LIBELLE_MOTIF[r.motif] ?? r.motif}</span>{" "}
                      {r.type}
                      {r.order_id ? ` · ${r.order_id}` : ""} · {nameOf(r.from)} ·{" "}
                      {formatRelative(r.at)}
                      {/* LA RAISON SURVIT AU REJET. Sans elle on saurait qu'on a
                          perdu quelque chose sans savoir quoi, ce qui ne vaut
                          guere mieux que le silence. */}
                      {r.raison && (
                        <span className="mt-1 block text-[11.5px] leading-relaxed text-rk-ghost">
                          {r.raison}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              {rejets.hint && (
                <p className="mt-3 text-[11.5px] leading-relaxed text-rk-ghost">{rejets.hint}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

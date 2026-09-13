// COMMENTAIRES DE REVIEW + ENVOI + DIFF (lots 1b + 1c). Sur la vue Document Plate
// readOnly : selectionner un passage (souris) ou un mot (double-clic), y attacher une
// remarque (DECORATION Slate, jamais une marque du document), accumuler une FILE, la
// vider ; PUIS choisir un agent, ENVOYER (chat.send, texte structure), capturer un
// INSTANTANE, et sur "Voir les changements" afficher le DIFF avant/apres. Tout est
// EPHEMERE (etat en memoire, aucun verbe moteur cote ce composant, aucune persistance).
// Pas d'edition (lot 2). Regle 11 : aucun emoji ni tiret long, y compris dans l'envoi.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plate, PlateContent, usePlateEditor } from "platejs/react";
import { RangeApi } from "platejs";
import { MarkdownPlugin } from "@platejs/markdown";
import { COMPONENTS, PLUGINS } from "./DocumentView";
import { extraireContexte } from "@/lib/commentaire-contexte.mjs";
import { formaterMessageReview } from "@/lib/message-review.mjs";
import { splitFrontmatter } from "@/lib/frontmatter.mjs";
import { aplatirTexte, normaliserPourComparaison } from "@/lib/aplatir-texte.mjs";
import { perteAuRoundTrip } from "@/lib/fidelite-md.mjs";
import { agentHost } from "@/lib/agentHost";

type Point = { path: number[]; offset: number };
type Plage = { anchor: Point; focus: Point };
interface Commentaire { id: string; range: Plage; passage: string; contexte: string; remarque: string }
interface EnAttente { range: Plage; passage: string; contexte: string; rect: { top: number; left: number } | null }
interface AgentInfo { slug: string; name?: string; status?: string }
interface DocRead { mode: "text" | "none"; text?: string; missing?: boolean }
type DiffPart = { value: string; added?: boolean; removed?: boolean };
type DiffEtat = { mode: "modifie"; parts: DiffPart[] } | { mode: "inchange" } | { mode: "disparu" } | null;

const lire = (slug: string, path: string) =>
  agentHost.request<DocRead>("project.asset.read", { slug, path });

// DETTE POLLING -> EVENEMENT SOLDEE (lot 2c). Le diff automatique du 1d POLLAIT
// project.asset.read a intervalle borne (2,5 s) avec un timeout (10 min) et des etats
// visibles attente/timeout. Il est REMPLACE par l'evenement moteur project.asset.changed
// (verbe project.asset.watch cote vue Document, fs.watch cote moteur) : a la reception
// d'un evenement externe, on relit UNE fois et on diffe. Plus de minuterie, plus de
// timeout, plus de __pollDiffConfig. Le bouton manuel "Voir les changements" reste en
// secours ; si la surveillance n'a pas pu s'armer, on le dit.

export function CommentedMarkdown({
  markdown,
  projectSlug,
  path,
  cheminRelatif,
  onCount,
  onFidelite,
  evExterne,
  surveillanceIndispo,
}: {
  markdown: string;
  projectSlug: string;
  path: string;
  cheminRelatif: string;
  onCount?: (n: number) => void;
  // Rapporte a l'ouverture si le round-trip d'edition perdrait du contenu (fence
  // dans une liste) : la vue Document en tire la lecture seule forcee (pas de Modifier).
  onFidelite?: (perte: boolean) => void;
  // Evenement moteur project.asset.changed origine externe (lot 2c), remonte par la
  // vue Document. `n` incremente a chaque evenement ; `disparu` = fichier supprime.
  // Remplace le polling du 1d : re-lecture + diff a la reception, pas sur minuterie.
  evExterne?: { n: number; disparu: boolean };
  // La surveillance temps reel n'a pas pu s'armer : on le dit et on garde le manuel.
  surveillanceIndispo?: boolean;
}) {
  const editor = usePlateEditor({ plugins: PLUGINS, components: COMPONENTS });
  const [contenu, setContenu] = useState(markdown);
  const [comments, setComments] = useState<Commentaire[]>([]);
  const [pending, setPending] = useState<EnAttente | null>(null);
  const [saisie, setSaisie] = useState(false);
  const [brouillon, setBrouillon] = useState("");
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [slug, setSlug] = useState("");
  const [snapshot, setSnapshot] = useState<{ avant: string; agent: string; at: string } | null>(null);
  const [signal, setSignal] = useState<string[]>([]);
  const [diff, setDiff] = useState<DiffEtat>(null);
  const nextId = useRef(0);
  const diffScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    editor.tf.reset();
    const valeur = editor.getApi(MarkdownPlugin).markdown.deserialize(contenu);
    editor.tf.setValue(valeur);
    (window as unknown as { __docEditor?: unknown }).__docEditor = editor;
    // Verdict de fidelite a l'ouverture : si le round-trip d'edition perdrait du
    // contenu (fence dans une liste), la vue Document ouvre en lecture seule.
    try {
      onFidelite?.(perteAuRoundTrip(editor, valeur as unknown[]));
    } catch {
      onFidelite?.(false);
    }
  }, [contenu, editor, onFidelite]);

  useEffect(() => {
    let vivant = true;
    agentHost
      .request<AgentInfo[]>("agent.list", {})
      .then((liste) => {
        if (!vivant) return;
        const arr = Array.isArray(liste) ? liste : [];
        setAgents(arr);
        setSlug((s) => s || arr[0]?.slug || "");
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, []);

  useEffect(() => {
    onCount?.(comments.length);
  }, [comments.length, onCount]);

  // Construit l'etat de diff (jsdiff en import dynamique = lazy). "inchange" quand le
  // contenu relu est identique a l'instantane ; "modifie" sinon. Memoise (deps vides)
  // pour rester stable entre les rendus (l'effet de diff par evenement en depend).
  const construireDiff = useCallback(async (avant: string, apres: string): Promise<DiffEtat> => {
    if (apres === avant) return { mode: "inchange" };
    const { diffLines } = await import("diff");
    return { mode: "modifie", parts: diffLines(avant, apres) as DiffPart[] };
  }, []);

  // DIFF AUTOMATIQUE PAR EVENEMENT (lot 2c, REMPLACE le polling du 1d). A chaque
  // evenement externe remonte par la vue Document (evExterne.n incremente) ET seulement
  // si un INSTANTANE existe - snapshot n'est pose que par envoyer(), donc "un envoi est
  // parti" - on relit UNE fois et on diffe. Fichier disparu (evExterne.disparu OU
  // relecture missing) -> "disparu". Aucune minuterie, AUCUNE requete hors evenement
  // (le compteur __reads le prouve en test).
  useEffect(() => {
    if (!evExterne || evExterne.n === 0 || !snapshot) return;
    if (evExterne.disparu) {
      setDiff({ mode: "disparu" });
      return;
    }
    let vivant = true;
    (async () => {
      let relu: DocRead;
      try {
        relu = await lire(projectSlug, path);
      } catch {
        return; // erreur transitoire : le prochain evenement retentera
      }
      if (!vivant) return;
      if (relu.mode === "none" || relu.missing) {
        setDiff({ mode: "disparu" });
        return;
      }
      const etat = await construireDiff(snapshot.avant, relu.text ?? "");
      if (vivant) setDiff(etat);
    })();
    return () => {
      vivant = false;
    };
  }, [evExterne, snapshot, projectSlug, path, construireDiff]);

  // DEFILEMENT (lot 1d) : a l'affichage d'un diff modifie (auto OU manuel), amener la
  // PREMIERE modification dans l'ordre du document en haut du volet - pas la derniere,
  // pas le haut du document. On defile le CONTENEUR du diff (pas la page) pour ne rien
  // bouger d'autre. rAF pour laisser la vue diff se peindre avant de mesurer.
  useEffect(() => {
    if (diff?.mode !== "modifie") return;
    const raf = requestAnimationFrame(() => {
      const cont = diffScrollRef.current;
      if (!cont) return;
      const premier = cont.querySelector<HTMLElement>('[data-diff="add"], [data-diff="del"]');
      if (!premier) return;
      const dc = cont.getBoundingClientRect();
      const dp = premier.getBoundingClientRect();
      cont.scrollTop = Math.max(0, cont.scrollTop + dp.top - dc.top - 8);
    });
    return () => cancelAnimationFrame(raf);
  }, [diff]);

  const decorate = useCallback(
    ({ entry }: { entry: [unknown, number[]] }) => {
      const [node, p] = entry;
      const text = (node as { text?: string }).text;
      if (typeof text !== "string") return [];
      const nodeRange: Plage = { anchor: { path: p, offset: 0 }, focus: { path: p, offset: text.length } };
      const out: Array<Plage & { comment: string }> = [];
      for (const c of comments) {
        const inter = RangeApi.intersection(c.range as never, nodeRange as never) as Plage | null;
        if (inter) out.push({ ...inter, comment: c.id });
      }
      return out;
    },
    [comments],
  );

  const onSelectionSettle = useCallback(() => {
    window.setTimeout(() => {
      const sel = editor.selection as Plage | null;
      if (!sel || RangeApi.isCollapsed(sel as never)) {
        setPending((p) => (saisie ? p : null));
        return;
      }
      const passage = editor.api.string(sel as never);
      if (!passage.trim()) {
        setPending(null);
        return;
      }
      let contexte = passage;
      try {
        const blockEntry = editor.api.block({ at: (sel as Plage).anchor as never }) as [unknown, number[]] | undefined;
        const blocTexte = blockEntry ? editor.api.string(blockEntry[1] as never) : passage;
        contexte = extraireContexte(blocTexte, passage);
      } catch {
        contexte = passage;
      }
      const domSel = window.getSelection();
      const rect = domSel && domSel.rangeCount ? domSel.getRangeAt(0).getBoundingClientRect() : null;
      setPending({
        range: { anchor: (sel as Plage).anchor, focus: (sel as Plage).focus },
        passage,
        contexte,
        rect: rect ? { top: rect.top, left: rect.left } : null,
      });
    }, 40);
  }, [editor, saisie]);

  const valider = () => {
    if (!pending || !brouillon.trim()) return;
    setComments((cs) => [
      ...cs,
      { id: "c" + ++nextId.current, range: pending.range, passage: pending.passage, contexte: pending.contexte, remarque: brouillon.trim() },
    ]);
    setSaisie(false);
    setBrouillon("");
    setPending(null);
  };
  const annuler = () => { setSaisie(false); setBrouillon(""); setPending(null); };
  const supprimer = (id: string) => setComments((cs) => cs.filter((c) => c.id !== id));

  // ENVOI : GARDE passage-disparu (relire, verifier chaque passage), envoyer les presents,
  // signaler+bloquer les disparus, capturer l'instantane "avant", vider la file des envoyees.
  // Attend qu'un agent passe a running apres agent.start (poll court agent.list, timeout).
  const attendreRunning = async (cible: string, timeoutMs: number) => {
    const debut = Date.now();
    while (Date.now() - debut < timeoutMs) {
      try {
        const liste = await agentHost.request<AgentInfo[]>("agent.list", {});
        const a = (Array.isArray(liste) ? liste : []).find((x) => x.slug === cible);
        if (a && a.status !== "stopped") {
          setAgents(Array.isArray(liste) ? liste : []);
          return true;
        }
      } catch {
        /* on retente */
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    return false;
  };

  const envoyer = async (aEnvoyer: Commentaire[]) => {
    setSignal([]);
    if (!slug) { setSignal(["Choisir un agent avant d'envoyer."]); return; }
    if (!aEnvoyer.length) return;
    let relu: DocRead;
    try { relu = await lire(projectSlug, path); } catch (e) { setSignal(["Lecture du fichier impossible : " + String((e as Error)?.message ?? e).slice(0, 80)]); return; }
    if (relu.mode === "none" || relu.missing) { setSignal(["Fichier introuvable, envoi impossible."]); return; }
    const source = relu.text ?? "";
    // GARDE RENDU CONTRE RENDU (fix 1c). Le passage vient de editor.api.string (texte RENDU,
    // sans syntaxe Markdown) ; le source relu est du markdown BRUT. Comparer l'un a l'autre
    // bloque a tort un passage qui traverse lien/gras/italique. On deserialise donc le source
    // par le MEME pipeline que l'affichage, on aplatit en texte plat, on normalise, puis
    // includes. Le vrai "disparu" (fichier modifie par l'agent) reste detecte car la relecture
    // est fraiche. On ne strippe JAMAIS le Markdown a la main (fragile).
    let renduNorm: string;
    try {
      const valeurSource = editor.getApi(MarkdownPlugin).markdown.deserialize(splitFrontmatter(source).body);
      renduNorm = normaliserPourComparaison(aplatirTexte(valeurSource as unknown[]));
    } catch {
      setSignal(["Verification du fichier impossible, envoi annule."]);
      return;
    }
    const existe = (c: Commentaire) => renduNorm.includes(normaliserPourComparaison(c.passage));
    const presents = aEnvoyer.filter(existe);
    const disparus = aEnvoyer.filter((c) => !existe(c));
    const messages = disparus.map((c) => `Passage disparu du fichier, non envoye : "${c.passage.slice(0, 40)}${c.passage.length > 40 ? "..." : ""}"`);
    if (presents.length) {
      // COLD-START (fix recette 1c) : un agent STOPPED n'est PAS reveille par le message (la
      // garde moteur "agent non demarre" est volontaire). On le demarre ici (agent.start, verbe
      // existant, zero modif moteur) et on attend qu'il soit running avant d'envoyer.
      const info = agents.find((a) => a.slug === slug);
      if (info?.status === "stopped") {
        try {
          await agentHost.request("agent.start", { agent: slug });
        } catch (e) {
          setSignal(["Demarrage de l'agent impossible : " + String((e as Error)?.message ?? e).slice(0, 80)]);
          return;
        }
        const monte = await attendreRunning(slug, 8000);
        if (!monte) {
          setSignal(["L'agent " + slug + " n'a pas demarre a temps, envoi annule."]);
          return;
        }
      }
      const texte = formaterMessageReview(cheminRelatif, presents.map((c) => ({ passage: c.passage, contexte: c.contexte, remarque: c.remarque })));
      try {
        await agentHost.request("chat.send", { agent: slug, text: texte });
      } catch (e) {
        setSignal(["Envoi echoue : " + String((e as Error)?.message ?? e).slice(0, 80)]);
        return;
      }
      setSnapshot({ avant: source, agent: slug, at: new Date().toISOString() });
      const envoyes = new Set(presents.map((c) => c.id));
      setComments((cs) => cs.filter((c) => !envoyes.has(c.id)));
    }
    setSignal(messages);
  };

  // VOIR LES CHANGEMENTS (bouton manuel, en SECOURS du diff automatique par evenement :
  // couvre un evenement manque ou une surveillance indisponible). Relit, compare a
  // l'instantane, affiche l'etat (modifie / inchange / disparu).
  const voirChangements = async () => {
    if (!snapshot) return;
    let relu: DocRead;
    try { relu = await lire(projectSlug, path); } catch { setDiff({ mode: "disparu" }); return; }
    if (relu.mode === "none" || relu.missing) { setDiff({ mode: "disparu" }); return; }
    setDiff(await construireDiff(snapshot.avant, relu.text ?? ""));
  };

  // VOIR LA NOUVELLE VERSION : recharge le rendu sur le contenu actuel, oublie l'instantane.
  const voirNouvelleVersion = async () => {
    let relu: DocRead;
    try { relu = await lire(projectSlug, path); } catch { return; }
    if (relu.mode === "text") setContenu(splitFrontmatter(relu.text ?? "").body);
    setSnapshot(null);
    setDiff(null);
    setComments([]);
  };

  const boutonPos = useMemo(() => {
    if (!pending) return null;
    if (pending.rect) return { top: Math.max(8, pending.rect.top - 40), left: pending.rect.left };
    return { top: 96, left: 96 };
  }, [pending]);

  const diffModifie = diff?.mode === "modifie" ? diff : null;

  return (
    <div className="flex min-h-0 flex-1">
      {/* Colonne document : editeur read-only OU vue diff */}
      {diffModifie ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="vue-diff">
          <div className="flex flex-none items-center justify-between gap-3 border-b border-rk-line bg-rk-header px-4 py-2">
            <span className="text-[12.5px] text-rk-accent-txt">L'agent a modifie le document.</span>
            <div className="flex flex-none gap-2">
              <button type="button" onClick={() => setDiff(null)} className="rk-btn-3">Fermer le diff</button>
              <button type="button" data-testid="nouvelle-version" onClick={voirNouvelleVersion} className="rk-btn-3 text-rk-accent-txt">
                Voir la nouvelle version
              </button>
            </div>
          </div>
          <div ref={diffScrollRef} data-testid="diff-scroll" className="min-h-0 flex-1 overflow-y-auto py-2 font-mono text-[12.5px] leading-relaxed">
            {diffModifie.parts.flatMap((part, pi) => {
              const lignes = part.value.replace(/\n$/, "").split("\n");
              // Lot 1d : plus de gouttiere de signes (+/-). min-h maintient la hauteur
              // des lignes vides (sans le signe, un div vide s'effondrerait) pour garder
              // la lisibilite ligne a ligne.
              //
              // LES COULEURS SONT DES JETONS DEPUIS LE LOT 4d. Elles etaient ecrites en
              // Tailwind brut (`bg-emerald-500/15`, `bg-red-500/15`) ICI et une seconde
              // fois dans DocumentEditor : deux exemplaires d'une meme decision, hors du
              // systeme, donc ne suivant ni le theme ni le contraste mesure. Elles sont
              // la SEULE exception au tricolore, et c'est la maquette qui la sanctionne
              // (berlioz-document.html l.163), pas moi.
              //
              // LA COULEUR N'EST JAMAIS SEULE : le retrait porte aussi le texte barre.
              // Les deux se lisent sans percevoir la teinte.
              const cls = part.added
                ? "rk-diff-add"
                : part.removed
                  ? "rk-diff-del"
                  : "rk-diff-ctx";
              return lignes.map((ln, li) => (
                <div key={pi + "-" + li} className={"min-h-[1.625em] whitespace-pre-wrap px-4 " + cls} data-diff={part.added ? "add" : part.removed ? "del" : "ctx"}>
                  {ln}
                </div>
              ));
            })}
          </div>
        </div>
      ) : (
        <div
          className="min-h-0 min-w-0 flex-1 overflow-y-auto"
          data-testid="doc-scroll"
          onMouseUp={onSelectionSettle}
          onDoubleClick={onSelectionSettle}
        >
          {/* LA MESURE DE LECTURE (V7 .doc) : 74ch et des marges genereuses.
              L'ancienne forme etait `max-w-[74ch] px-6 py-5` - la bonne largeur,
              mais colle au bord. V7 respire a 44/56, et le grand creux du bas
              (140 px) sert a autre chose qu'a l'esthetique : il permet de
              faire defiler le DERNIER paragraphe jusqu'au milieu de l'ecran
              pour le commenter, au lieu de le laisser coince en bas. */}
          <div className="rk-doc text-[14px] text-rk-bright">
            <Plate editor={editor}>
              <PlateContent readOnly decorate={decorate as never} className="outline-none" />
            </Plate>
          </div>
        </div>
      )}

      {/* Volet FILE + envoi (V7 .rail) */}
      <aside data-testid="file-remarques" className="rk-rail w-[320px] flex-none">
        <div className="rk-rail-tete flex flex-col gap-2 px-4 py-2.5">
          <div className="flex items-baseline justify-between">
            <span className="rk-libelle">Remarques</span>
            <span className="rk-libelle" data-testid="compteur">{comments.length}</span>
          </div>
          {/* Selecteur d'agent : TOUS les agents, sans filtre projet (decision Matteo) */}
          <div className="flex items-center gap-2">
            <select
              data-testid="selecteur-agent"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="min-w-0 flex-1 border border-rk-line bg-rk-field px-2 py-1 text-[12.5px] text-rk-bright outline-none"
            >
              {agents.length === 0 && <option value="">aucun agent</option>}
              {agents.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {(a.name || a.slug) + (a.status ? " (" + a.status + ")" : "")}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="tout-envoyer"
              disabled={!comments.length || !slug}
              onClick={() => envoyer(comments)}
              className="rk-btn-3 flex-none disabled:opacity-40"
            >
              Tout envoyer
            </button>
          </div>
          {snapshot && (
            <button type="button" data-testid="voir-changements" onClick={voirChangements} className="rk-btn-3 text-left">
              Voir les changements ({snapshot.agent})
            </button>
          )}
          {/* Apres un envoi, on attend l'EVENEMENT moteur (lot 2c : plus de polling ni
              de timeout) : le diff apparait tout seul a la reception. Regle 11 : pas d'emoji. */}
          {snapshot && !diff && (
            <span data-testid="attente-evenement" className="text-[12px] text-rk-faint">
              En attente des modifications de {snapshot.agent} (elles apparaitront automatiquement).
            </span>
          )}
          {surveillanceIndispo && (
            <span data-testid="surveillance-indispo" className="text-[12px] text-rk-accent-txt">
              Surveillance temps reel indisponible. Utilisez Voir les changements.
            </span>
          )}
          {diff?.mode === "inchange" && (
            <span data-testid="diff-inchange" className="text-[12px] text-rk-faint">Aucun changement pour l'instant.</span>
          )}
          {diff?.mode === "disparu" && (
            <span data-testid="diff-disparu" className="text-[12px] text-rk-accent-txt">Le fichier a disparu.</span>
          )}
          {signal.length > 0 && (
            <div data-testid="signal-envoi" className="flex flex-col gap-1 border border-rk-accent bg-rk-field px-2 py-1.5">
              {signal.map((m, i) => (
                <span key={i} className="text-[11.5px] text-rk-accent-txt">{m}</span>
              ))}
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {comments.length === 0 ? (
            <p className="px-4 py-4 text-[12px] text-rk-faint">
              Selectionnez un passage (ou double-cliquez un mot) pour le commenter.
            </p>
          ) : (
            comments.map((c) => (
              // LA CARTE DE REMARQUE (V7 .rem) : le passage cite entre guillemets
              // francais - portes par le CSS (`quotes`) et non tapes dans le JSX,
              // pour qu'ils suivent la langue et non le gabarit.
              <div key={c.id} data-testid="remarque" className="rk-rem">
                <q className="block border-l-2 border-rk-accent pl-2.5 text-[12px] leading-[1.5] text-rk-mid" title={c.contexte}>
                  {c.passage}
                </q>
                <p className="mt-2 text-[12px] leading-[1.55] text-rk-bright">{c.remarque}</p>
                <div className="mt-2.5 flex justify-end gap-4 text-[10px] font-bold tracking-[0.12em] uppercase">
                  <button type="button" data-testid="envoyer-un" disabled={!slug} onClick={() => envoyer([c])} className="text-rk-dim underline underline-offset-[3px] hover:text-rk-accent-txt disabled:opacity-40">
                    Envoyer
                  </button>
                  <button type="button" data-testid="supprimer" onClick={() => supprimer(c.id)} className="text-rk-dim underline underline-offset-[3px] hover:text-rk-accent-txt">
                    Supprimer
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* LE BOUTON FLOTTANT (V7 .pop) : plein d'encre, ombre dure ORANGE.
          IL N'AVAIT AUCUNE OMBRE, et personne ne l'avait vu. Il portait
          `shadow-md`, un utilitaire Tailwind que `@layer base` annule -
          `*:not(.rk-ombre-dure) { box-shadow: none !important }`. La classe
          etait donc INERTE depuis qu'elle a ete ecrite : rien ne rougit, aucun
          vecteur ne juge une ombre, et le seul instrument capable de l'attraper
          etait le regard. Troisieme classe morte de cette famille trouvee dans
          le lot 4, apres le `rounded-full` de la barre de langages. */}
      {pending && !saisie && boutonPos && (
        <button
          type="button"
          data-testid="commenter"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setSaisie(true)}
          style={{ position: "fixed", top: boutonPos.top, left: boutonPos.left, zIndex: 50 }}
          className="rk-pop rk-ombre-dure--accent"
        >
          Commenter
        </button>
      )}
      {pending && saisie && boutonPos && (
        <div
          style={{ position: "fixed", top: boutonPos.top, left: boutonPos.left, zIndex: 50 }}
          className="rk-ombre-dure flex items-center gap-2 border border-rk-rule bg-rk-field p-2"
        >
          <input
            autoFocus
            data-testid="saisie-remarque"
            value={brouillon}
            onChange={(e) => setBrouillon(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); valider(); }
              if (e.key === "Escape") { e.preventDefault(); annuler(); }
            }}
            placeholder="Votre remarque"
            className="w-[220px] border border-rk-line bg-rk-field px-2 py-1 text-[12.5px] text-rk-bright outline-none"
          />
          <button type="button" data-testid="valider" onClick={valider} className="rk-btn-3">Ajouter</button>
        </div>
      )}
    </div>
  );
}

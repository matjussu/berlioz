// RITUELS - les gestes qui manquaient a un moteur entier.
//
// Audit du 22/07 : ritual.create / list / due / run etaient testes (R1-R8)
// et TOTALEMENT absents de l'interface. Ce panneau consomme le moteur
// existant, il ne reimplemente aucune agregation.
//
// TROIS ARBITRAGES PRODUITS TENUS ICI (20/07, traces) :
// 1. MANUEL = MODE NOMINAL. La programmation horaire est une option
//    explicite, et un rituel programme reste INACTIF tant que l'automatisme
//    n'est pas demande : il ne s'obtient jamais par omission (R7, et U2
//    cote ecran).
// 2. Le mode rapide/complet se choisit AU DECLENCHEMENT, jamais dans la
//    config : "j'ai besoin du jugement des agents maintenant" est une
//    decision de l'instant, pas un reglage qu'on oublie et qui coute du
//    quota a chaque execution.
// 3. Ce qui n'est pas mesure n'est pas affiche : listes a null tant que le
//    moteur n'a pas repondu, et le resultat d'un declenchement montre l'etat
//    REEL rendu par le moteur (diffusion, marqueur), jamais une supposition.

import { useCallback, useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";

interface Rituel {
  slug: string;
  libelle: string;
  kind: "brief" | "digest";
  at: string | null;
  project: string;
  destination: { connector: string; conversation_id: string | number } | null;
  actif: boolean;
  last_success_at: string | null;
}

interface ResultatRun {
  slug: string;
  mode: string;
  bilans_count: number;
  text: string;
  vide: boolean;
  en_retard: { prevu: string; occurrences_manquees: number } | null;
  diffuse: boolean;
  diffusion_ok: boolean;
  marqueur_avance: boolean;
}

/** Meme forme que channel.list (verite du disque). */
interface CanalDisque {
  slug: string;
  started: boolean;
  unreadable?: boolean;
}

export function RitualsPanel({
  projects,
  onClose,
}: {
  projects: { slug: string; name: string }[];
  onClose: () => void;
}) {
  const [rituels, setRituels] = useState<Rituel[] | null>(null);
  const [dus, setDus] = useState<string[] | null>(null);
  const [canaux, setCanaux] = useState<CanalDisque[] | null>(null);

  const [slug, setSlug] = useState("");
  const [libelle, setLibelle] = useState("");
  const [kind, setKind] = useState<"brief" | "digest">("digest");
  const [projet, setProjet] = useState(projects[0]?.slug ?? "");
  const [programme, setProgramme] = useState(false);
  const [at, setAt] = useState("08:00");
  const [activer, setActiver] = useState(false);
  const [destination, setDestination] = useState("");
  const [conversation, setConversation] = useState("");

  const [choixMode, setChoixMode] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ResultatRun | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const relire = useCallback(async () => {
    try {
      const [liste, du, ch] = await Promise.all([
        agentHost.request<Rituel[]>("ritual.list", undefined),
        agentHost.request<string[]>("ritual.due", undefined),
        agentHost.request<CanalDisque[]>("channel.list", undefined),
      ]);
      setRituels(liste ?? []);
      setDus(du ?? []);
      setCanaux(ch ?? []);
    } catch (e) {
      // Tout ce que cette lecture alimentait redevient "non mesure" - un
      // selecteur nourri par une lecture qui vient d'echouer serait un etat
      // qui survit a l'evenement qu'il decrit.
      setRituels(null);
      setDus(null);
      setCanaux(null);
      setErreur(String((e as Error)?.message ?? e));
    }
  }, []);

  useEffect(() => {
    void relire();
  }, [relire]);

  const agir = async (fn: () => Promise<unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      await fn();
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const creer = () =>
    agir(async () => {
      await agentHost.request("ritual.create", {
        slug: slug.trim(),
        libelle: libelle.trim() || slug.trim(),
        kind,
        // `at` absent = manuel, le mode nominal. L'heure ne part que si la
        // programmation a ete demandee explicitement.
        at: programme ? at : null,
        project: projet,
        destination: destination
          ? { connector: destination, conversation_id: conversation.trim() }
          : null,
        // L'automatisme se DEMANDE : on n'envoie `actif` QUE sur demande
        // explicite (case cochee). Sans demande, on n'envoie RIEN - le
        // defaut appartient au MOTEUR, seule source de verite de la regle
        // "jamais par omission". Envoyer false ici dupliquerait la garantie
        // cote ecran et rendrait le levier de falsification aveugle.
        actif: programme && activer ? true : undefined,
      });
      setSlug("");
      setLibelle("");
      setProgramme(false);
      setActiver(false);
      setDestination("");
      setConversation("");
    });

  const declencher = (rituelSlug: string, mode: "rapide" | "complet") => {
    // Le resultat precedent tombe AVANT le geste : un declenchement qui
    // echoue ne doit pas laisser un ancien resultat rassurer sous l'erreur.
    setResultat(null);
    return agir(async () => {
      const r = await agentHost.request<ResultatRun>("ritual.run", {
        slug: rituelSlug,
        manuel: true,
        mode,
      });
      setResultat(r);
      setChoixMode(null);
    });
  };

  const champ =
    "rounded-lg border border-[#2a2a2a] bg-[#141414] px-3 py-2 text-[13px] text-rk-bright outline-none focus:border-[#3a3a3a]";
  const bouton =
    "rounded-lg border border-[#333] px-3 py-1.5 text-[12.5px] text-rk-mid transition-colors hover:text-rk-bright disabled:opacity-40";

  const canauxDemarrables = (canaux ?? []).filter((c) => !c.unreadable);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-8">
      <div className="flex max-h-full w-[620px] flex-col overflow-hidden rounded-[14px] border border-[#232323] bg-[#0f0f0f]">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[15px] font-semibold text-rk-bright">Rituels</span>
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
            <span className="text-[13px] font-semibold text-rk-strong">Nouveau rituel</span>
            <p className="text-[12.5px] leading-relaxed text-rk-dim">
              Un rituel produit un brief ou un digest de projet, à la demande. Le déclenchement
              manuel est le mode nominal.
            </p>
            {projects.length === 0 ? (
              <div className="text-[12.5px] text-rk-ghost">
                Aucun projet dans l’espace de travail : un rituel porte sur un projet.
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <input
                    className={`${champ} w-[150px]`}
                    value={slug}
                    placeholder="slug-du-rituel"
                    aria-label="Slug du rituel"
                    onChange={(e) => setSlug(e.target.value)}
                  />
                  <input
                    className={`${champ} flex-1`}
                    value={libelle}
                    placeholder="libellé"
                    aria-label="Libellé du rituel"
                    onChange={(e) => setLibelle(e.target.value)}
                  />
                  <select
                    className={champ}
                    value={kind}
                    aria-label="Type de rituel"
                    onChange={(e) => setKind(e.target.value as "brief" | "digest")}
                  >
                    <option value="digest">digest</option>
                    <option value="brief">brief</option>
                  </select>
                  <select
                    className={champ}
                    value={projet}
                    aria-label="Projet du rituel"
                    onChange={(e) => setProjet(e.target.value)}
                  >
                    {projects.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name ?? p.slug}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-[12.5px] text-rk-dim">
                  <input
                    type="checkbox"
                    checked={programme}
                    aria-label="Programmer une heure"
                    onChange={(e) => setProgramme(e.target.checked)}
                  />
                  Programmer une heure (option : sans elle, le rituel est manuel)
                </label>
                {programme && (
                  <div className="flex flex-col gap-2 pl-6">
                    <input
                      type="time"
                      className={`${champ} w-[130px]`}
                      value={at}
                      aria-label="Heure programmée"
                      onChange={(e) => setAt(e.target.value)}
                    />
                    <label className="flex items-center gap-2 text-[12.5px] text-rk-dim">
                      <input
                        type="checkbox"
                        checked={activer}
                        aria-label="Activer l'exécution automatique"
                        onChange={(e) => setActiver(e.target.checked)}
                      />
                      Activer l’exécution automatique
                    </label>
                    {!activer && (
                      <p className="text-[12px] leading-relaxed text-rk-ghost">
                        Sans cette case, le rituel est créé INACTIF : l’automatisme se demande,
                        il ne s’obtient pas par omission. Le déclenchement manuel reste possible.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <select
                    className={champ}
                    value={destination}
                    aria-label="Destination du rituel"
                    onChange={(e) => setDestination(e.target.value)}
                  >
                    <option value="">Écran seulement</option>
                    {canauxDemarrables.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.slug}
                        {c.started ? "" : " (non démarré)"}
                      </option>
                    ))}
                  </select>
                  {destination && (
                    <input
                      className={`${champ} flex-1`}
                      value={conversation}
                      placeholder="identifiant de conversation appairée"
                      aria-label="Conversation de destination"
                      onChange={(e) => setConversation(e.target.value)}
                    />
                  )}
                </div>

                <button
                  type="button"
                  className="self-start rounded-lg bg-rk-accent px-[18px] py-2 text-[13px] font-semibold text-rk-accent-fg transition-all hover:bg-rk-accent-hi disabled:opacity-40"
                  disabled={
                    !slug.trim() ||
                    !projet ||
                    occupe ||
                    Boolean(destination && !conversation.trim())
                  }
                  onClick={creer}
                >
                  {occupe ? "…" : "Créer le rituel"}
                </button>
              </>
            )}
          </div>

          {/* ---------- liste ---------- */}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-rk-strong">Rituels existants</span>
            {rituels === null ? (
              <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
            ) : rituels.length === 0 ? (
              <div className="text-[12.5px] text-rk-ghost">Aucun rituel pour l’instant.</div>
            ) : (
              rituels.map((r) => {
                const du = (dus ?? []).includes(r.slug);
                return (
                  <div
                    key={r.slug}
                    className="flex flex-col gap-2 rounded-lg border border-rk-line-soft px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-rk-bright">
                        {r.libelle}
                      </span>
                      <span className="font-mono text-[11.5px] text-rk-ghost">{r.slug}</span>
                      <span className="text-[11.5px] text-rk-faint">{r.kind}</span>
                      <span className="text-[11.5px] text-rk-faint">projet {r.project}</span>
                      <span className="flex-1" />
                      {du && (
                        <span className="rounded-[9px] bg-rk-accent px-[7px] py-[1px] text-[11px] font-bold text-rk-accent-fg">
                          En retard
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[12px] text-rk-dim">
                      <span>
                        {r.at === null
                          ? "Manuel"
                          : `Programmé ${r.at} · ${r.actif ? "actif" : "INACTIF (automatisme non demandé)"}`}
                      </span>
                      <span>
                        {r.last_success_at
                          ? `Dernier succès ${new Date(r.last_success_at).toLocaleString("fr-FR")}`
                          : "Jamais exécuté avec succès"}
                      </span>
                      <span>{r.destination ? `→ ${r.destination.connector}` : "→ écran"}</span>
                    </div>
                    {choixMode === r.slug ? (
                      // LE CHOIX DU MODE, au declenchement. Deux gestes
                      // distincts et etiquetes par leur cout - jamais un
                      // reglage de config.
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className={bouton}
                          disabled={occupe}
                          aria-label={`Déclencher ${r.slug} en mode rapide`}
                          onClick={() => declencher(r.slug, "rapide")}
                        >
                          Rapide : données seules, aucune session
                        </button>
                        <button
                          type="button"
                          className={bouton}
                          disabled={occupe}
                          aria-label={`Déclencher ${r.slug} en mode complet`}
                          onClick={() => declencher(r.slug, "complet")}
                        >
                          Complet : bilan demandé à chaque agent (un tour par agent)
                        </button>
                        <button
                          type="button"
                          className="text-[12px] text-rk-ghost hover:text-rk-dim"
                          onClick={() => setChoixMode(null)}
                        >
                          annuler
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`${bouton} self-start`}
                        disabled={occupe}
                        aria-label={`Déclencher ${r.slug}`}
                        onClick={() => setChoixMode(r.slug)}
                      >
                        Déclencher…
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* ---------- resultat du dernier declenchement ---------- */}
          {resultat && (
            <div className="flex flex-col gap-2 border-t border-rk-line pt-4">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold text-rk-strong">
                  Résultat : {resultat.slug}
                </span>
                <span className="text-[11.5px] text-rk-faint">mode {resultat.mode}</span>
                {resultat.mode === "complet" && (
                  <span className="text-[11.5px] text-rk-faint">
                    {resultat.bilans_count} bilan(s)
                  </span>
                )}
              </div>
              {resultat.en_retard && (
                <p className="text-[12px] text-rk-dim">
                  Rattrapage : {resultat.en_retard.occurrences_manquees} occurrence(s) manquée(s),
                  couvertes par ce seul envoi.
                </p>
              )}
              {resultat.diffuse && (
                <p className={`text-[12px] ${resultat.diffusion_ok ? "text-rk-dim" : "text-rk-accent"}`}>
                  {resultat.diffusion_ok
                    ? "Diffusé sur le canal. Le marqueur de période a avancé."
                    : "Diffusion ÉCHOUÉE : le marqueur n'a pas avancé, la période sera reprise au prochain succès."}
                </p>
              )}
              <pre className="max-h-[260px] overflow-y-auto rounded-lg border border-rk-line-soft bg-[#141414] px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-rk-mid">
                {resultat.text}
              </pre>
            </div>
          )}

          {erreur && <div className="text-[12.5px] text-rk-accent">{erreur}</div>}
        </div>
      </div>
    </div>
  );
}

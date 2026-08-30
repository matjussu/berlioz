// AUTOMATISATIONS - la page repensee (refonte du chantier Rituels, 30/08).
//
// Une automatisation = une MISSION LIBRE en francais executee PAR un ou
// plusieurs agents a echeance programmee. Deux zones :
//   CREER : un texte libre (QUAND + QUOI) + un multi-select d'agents ->
//     l'IA INTERPRETE l'horaire -> CONFIRMATION obligatoire -> creation.
//     Rien n'est cree avant la confirmation (backend I1) ; un horaire illisible
//     bloque et se dit (backend I2).
//   GERER : liste des automatisations, ON/OFF, editer, supprimer, indicateur
//     derniere/prochaine execution.
//
// brief/digest garde SA surface (RitualsPanel, intouche) : lien en pied.
// Langage visuel repris de ChannelsPanel (Canaux) : meme coquille, memes
// tokens, meme sous-bloc de confirmation, meme honnetete "Etat non lu".

import { useCallback, useEffect, useState } from "react";
import { agentHost } from "@/lib/agentHost";
import { RitualsPanel } from "./RitualsPanel";

type Schedule =
  | { type: "interval"; every_minutes: number }
  | { type: "daily"; at: string }
  | { type: "weekly"; days: number[]; at: string };

interface Automation {
  slug: string;
  mission: string;
  agents: string[];
  schedule: Schedule;
  horaire_humain: string | null;
  actif: boolean;
  last_success_at: string | null;
  prochaine: string | null;
  en_vol?: unknown[];
}

interface InterpretationOk {
  ok: true;
  interpretation: { schedule: Schedule; horaire_humain: string | null; mission: string; agents: string[] };
}
interface InterpretationKo {
  ok: false;
  raison: string;
}
type Interpretation = InterpretationOk | InterpretationKo;

interface AgentBref {
  slug: string;
  name?: string;
}

const champ = "rk-champ";
const bouton = "rk-btn-3";

const JOURS = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

/** Slug derive de la mission (comme genererOrderId), unique contre l'existant. */
function slugifier(texte: string): string {
  const base = texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "automatisation";
}
function slugUnique(base: string, pris: Set<string>): string {
  if (!pris.has(base)) return base;
  for (let i = 2; i < 999; i++) if (!pris.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now()}`;
}

/** Rendu humain de secours d'un schedule structure (si pas de horaire_humain). */
function scheduleEnHumain(s: Schedule): string {
  if (s.type === "interval") {
    const m = s.every_minutes;
    return m % 60 === 0 ? `toutes les ${m / 60} h` : `toutes les ${m} min`;
  }
  if (s.type === "daily") return `chaque jour à ${s.at}`;
  return `${s.days.map((d) => JOURS[d] ?? d).join(", ")} à ${s.at}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

/** Chips d'agents cliquables (multi-select). Les agents ne viennent JAMAIS du texte. */
function ChoixAgents({
  agents,
  choisis,
  onToggle,
}: {
  agents: AgentBref[];
  choisis: string[];
  onToggle: (slug: string) => void;
}) {
  if (agents.length === 0) {
    return <div className="text-[12.5px] text-rk-ghost">Aucun agent : crée d’abord un agent à qui confier la mission.</div>;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {agents.map((a) => {
        const on = choisis.includes(a.slug);
        return (
          <button
            key={a.slug}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(a.slug)}
            className={`border px-3 py-1.5 text-[12.5px] transition-colors ${
              on ? "border-rk-rule bg-rk-sel text-rk-bright" : "border-rk-line text-rk-mid hover:text-rk-bright"
            }`}
          >
            {a.name ?? a.slug}
          </button>
        );
      })}
    </div>
  );
}

export function AutomationsPanel({
  agents,
  projects,
  onClose,
}: {
  agents: AgentBref[];
  projects: { slug: string; name: string }[];
  onClose: () => void;
}) {
  const [autos, setAutos] = useState<Automation[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [rapportsOuverts, setRapportsOuverts] = useState(false);

  // ---- creer ----
  const [texte, setTexte] = useState("");
  const [choisis, setChoisis] = useState<string[]>([]);
  const [interp, setInterp] = useState<Interpretation | null>(null);

  // ---- editer / supprimer ----
  const [editSlug, setEditSlug] = useState<string | null>(null);
  const [editTexte, setEditTexte] = useState("");
  const [editChoisis, setEditChoisis] = useState<string[]>([]);
  const [editInterp, setEditInterp] = useState<InterpretationKo | null>(null);
  const [confirmSuppr, setConfirmSuppr] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      const l = await agentHost.request<Automation[]>("automation.list", undefined);
      setAutos(l ?? []);
    } catch (e) {
      // une lecture qui echoue redevient "non mesure", jamais une liste vide rassurante
      setAutos(null);
      setErreur(String((e as Error)?.message ?? e));
    }
  }, []);

  useEffect(() => {
    void relire();
  }, [relire]);

  const toggleChoix = (slug: string) =>
    setChoisis((c) => (c.includes(slug) ? c.filter((x) => x !== slug) : [...c, slug]));

  const interpreter = async () => {
    setOccupe(true);
    setErreur(null);
    setInterp(null);
    try {
      const r = await agentHost.request<Interpretation>("automation.interpret", {
        texte: texte.trim(),
        agents: choisis,
      });
      setInterp(r);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const confirmer = async () => {
    if (!interp?.ok) return;
    setOccupe(true);
    setErreur(null);
    try {
      const pris = new Set((autos ?? []).map((a) => a.slug));
      const slug = slugUnique(slugifier(interp.interpretation.mission), pris);
      await agentHost.request("automation.create", {
        slug,
        mission: interp.interpretation.mission,
        agents: interp.interpretation.agents,
        schedule: interp.interpretation.schedule,
        horaire_humain: interp.interpretation.horaire_humain,
        // la CONFIRMATION est la demande explicite d'activer (jamais par omission).
        actif: true,
      });
      setTexte("");
      setChoisis([]);
      setInterp(null);
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const basculer = async (a: Automation) => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("automation.toggle", { slug: a.slug, actif: !a.actif });
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const supprimer = async (slug: string) => {
    setOccupe(true);
    setErreur(null);
    try {
      await agentHost.request("automation.delete", { slug });
      setConfirmSuppr(null);
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const ouvrirEdition = (a: Automation) => {
    setEditSlug(a.slug);
    setEditTexte(a.mission);
    setEditChoisis(a.agents);
    setEditInterp(null);
  };
  const toggleEditChoix = (slug: string) =>
    setEditChoisis((c) => (c.includes(slug) ? c.filter((x) => x !== slug) : [...c, slug]));

  // Editer re-interprete l'horaire (le texte a pu changer), puis enregistre. Un
  // horaire redevenu illisible BLOQUE l'enregistrement (meme regle qu'a la creation).
  const enregistrerEdition = async (slug: string) => {
    setOccupe(true);
    setErreur(null);
    setEditInterp(null);
    try {
      const r = await agentHost.request<Interpretation>("automation.interpret", {
        texte: editTexte.trim(),
        agents: editChoisis,
      });
      if (!r.ok) {
        setEditInterp(r);
        return;
      }
      await agentHost.request("automation.update", {
        slug,
        mission: r.interpretation.mission,
        agents: r.interpretation.agents,
        schedule: r.interpretation.schedule,
        horaire_humain: r.interpretation.horaire_humain,
      });
      setEditSlug(null);
      await relire();
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const peutInterpreter = texte.trim().length > 0 && choisis.length > 0 && !occupe;

  return (
    <div data-surface="rituels" className="absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8">
      <div className="flex max-h-full w-[620px] flex-col overflow-hidden border border-rk-line bg-rk-panel">
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">Automatisations</span>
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
            <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Nouvelle automatisation</span>
            <p className="rk-prose">
              Décris en français QUAND et QUOI. L’horaire est lu dans le texte ; la mission est confiée
              telle quelle aux agents choisis. Ex : « toutes les 30 minutes, résume les news tech ».
            </p>
            <textarea
              className={`${champ} min-h-[64px] resize-y`}
              value={texte}
              placeholder="toutes les 30 minutes, résume les news tech"
              aria-label="Instruction de l'automatisation"
              onChange={(e) => {
                setTexte(e.target.value);
                setInterp(null); // le texte change -> l'ancienne interpretation ne vaut plus
              }}
            />
            <span className="text-[11.5px] text-rk-ghost">Agents (un ou plusieurs)</span>
            <ChoixAgents agents={agents} choisis={choisis} onToggle={toggleChoix} />

            <button type="button" className="self-start rk-btn" disabled={!peutInterpreter} onClick={interpreter}>
              {occupe && !interp ? "J’interprète…" : "Interpréter"}
            </button>

            {/* sous-bloc de confirmation (patron Canaux) */}
            {interp && interp.ok && (
              <div className="flex flex-col gap-2 border border-rk-line-soft px-3.5 py-3">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Ce que j’ai compris</span>
                <div className="flex flex-col gap-1 text-[12.5px] text-rk-mid">
                  <div>
                    <span className="text-rk-ghost">Horaire : </span>
                    {interp.interpretation.horaire_humain ?? scheduleEnHumain(interp.interpretation.schedule)}
                  </div>
                  <div>
                    <span className="text-rk-ghost">Mission : </span>
                    {interp.interpretation.mission}
                  </div>
                  <div>
                    <span className="text-rk-ghost">Agents : </span>
                    {interp.interpretation.agents.join(", ") || "—"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" className="rk-btn" disabled={occupe} onClick={confirmer}>
                    {occupe ? "…" : "Confirmer et activer"}
                  </button>
                  <button
                    type="button"
                    className="text-[12px] text-rk-ghost hover:text-rk-dim"
                    onClick={() => setInterp(null)}
                  >
                    corriger
                  </button>
                </div>
              </div>
            )}
            {interp && !interp.ok && (
              <div className="border border-rk-line-soft px-3.5 py-3 text-[12.5px] text-rk-ghost">
                Je n’ai pas compris l’horaire : {interp.raison}. Reformule le QUAND (ex : « toutes les 2 heures »,
                « chaque jour à 8h »).
              </div>
            )}
          </div>

          {/* ---------- gerer ---------- */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-rk-strong">Automatisations existantes</span>
            {autos === null ? (
              <div className="text-[12.5px] text-rk-ghost">État non lu.</div>
            ) : autos.length === 0 ? (
              <div className="text-[12.5px] text-rk-ghost">Aucune automatisation pour l’instant.</div>
            ) : (
              autos.map((a) => {
                const enVol = Array.isArray(a.en_vol) && a.en_vol.length > 0;
                const horaire = a.horaire_humain ?? scheduleEnHumain(a.schedule);
                return (
                  <div key={a.slug} className="flex flex-col gap-2 border border-rk-line-soft px-3 py-2.5">
                    {editSlug === a.slug ? (
                      // ---- edition inline ----
                      <div className="flex flex-col gap-2">
                        <textarea
                          className={`${champ} min-h-[56px] resize-y`}
                          value={editTexte}
                          aria-label="Modifier l'instruction"
                          onChange={(e) => {
                            setEditTexte(e.target.value);
                            setEditInterp(null);
                          }}
                        />
                        <ChoixAgents agents={agents} choisis={editChoisis} onToggle={toggleEditChoix} />
                        {editInterp && (
                          <div className="text-[12.5px] text-rk-ghost">
                            Horaire non compris : {editInterp.raison}. Reformule le QUAND.
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className={bouton}
                            disabled={!editTexte.trim() || editChoisis.length === 0 || occupe}
                            onClick={() => enregistrerEdition(a.slug)}
                          >
                            {occupe ? "…" : "Ré-interpréter et enregistrer"}
                          </button>
                          <button
                            type="button"
                            className="text-[12px] text-rk-ghost hover:text-rk-dim"
                            onClick={() => setEditSlug(null)}
                          >
                            annuler
                          </button>
                        </div>
                      </div>
                    ) : (
                      // ---- ligne normale ----
                      <>
                        <div className="flex items-center gap-2">
                          <span className="flex-1 text-[12.5px] text-rk-bright">{a.mission}</span>
                          {enVol && (
                            <span className="text-[11px] text-rk-faint">occurrence en cours…</span>
                          )}
                          <button
                            type="button"
                            aria-pressed={a.actif}
                            aria-label={a.actif ? "Éteindre" : "Allumer"}
                            disabled={occupe}
                            onClick={() => basculer(a)}
                            className={`border px-2.5 py-1 text-[11px] font-bold tracking-[0.08em] uppercase transition-colors ${
                              a.actif
                                ? "border-rk-rule bg-rk-sel text-rk-bright"
                                : "border-rk-line text-rk-ghost hover:text-rk-mid"
                            }`}
                          >
                            {a.actif ? "ON" : "OFF"}
                          </button>
                        </div>
                        <div className="flex items-center gap-3 text-[12px] text-rk-dim">
                          <span>{horaire}</span>
                          <span>{a.agents.join(", ")}</span>
                          {!a.actif && <span className="text-rk-ghost">éteinte</span>}
                        </div>
                        <div className="flex items-center gap-3 text-[11.5px] text-rk-faint">
                          <span>Dernière : {fmtDate(a.last_success_at)}</span>
                          <span>Prochaine : {a.actif ? fmtDate(a.prochaine) : "—"}</span>
                          <span className="flex-1" />
                          {confirmSuppr === a.slug ? (
                            <>
                              <span className="text-rk-ghost">supprimer ?</span>
                              <button
                                type="button"
                                className="text-rk-accent-txt hover:underline"
                                disabled={occupe}
                                onClick={() => supprimer(a.slug)}
                              >
                                oui
                              </button>
                              <button
                                type="button"
                                className="text-rk-ghost hover:text-rk-dim"
                                onClick={() => setConfirmSuppr(null)}
                              >
                                non
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="text-rk-ghost hover:text-rk-mid"
                                onClick={() => ouvrirEdition(a)}
                              >
                                éditer
                              </button>
                              <button
                                type="button"
                                className="text-rk-ghost hover:text-rk-mid"
                                onClick={() => setConfirmSuppr(a.slug)}
                              >
                                supprimer
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* ---------- lien vers les rapports (brief/digest, surface distincte) ---------- */}
          <div className="border-t border-rk-line pt-4">
            <button
              type="button"
              onClick={() => setRapportsOuverts(true)}
              className="text-[12px] text-rk-ghost underline underline-offset-2 transition-colors hover:text-rk-dim"
            >
              Rapports de projet (brief / digest) →
            </button>
          </div>

          {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}
        </div>
      </div>

      {rapportsOuverts && <RitualsPanel projects={projects} onClose={() => setRapportsOuverts(false)} />}
    </div>
  );
}

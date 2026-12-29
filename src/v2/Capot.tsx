// Sous le capot : ce qui définit un agent, tel que son programme l'a chargé. En lecture
// seule. Les textes longs sont repliés : on lit la liste, on ouvre ce qu'on veut lire.

import { useState, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { libelleEffort } from "./agents";
import { nomFichier, taille, motsDeCommande } from "./capot-lecture";
import { court } from "./chemin";
import { Lecture } from "./Lecture";
import { moment } from "./mission";
import type { Capot as Definition, FicheAgent } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

const MONTRES = 6;
const APRES = "Connus après son premier message.";

function Bloc({ titre, note, children }: { titre: string; note?: string; children: ReactNode }) {
  return (
    <section className="v2-bloc" aria-label={titre}>
      <header>
        <h3>{titre}</h3>
        {note && <span className="v2-auteur">{note}</span>}
      </header>
      {children}
    </section>
  );
}

function Repli({ titre, detail, children }: { titre: string; detail?: string; children: ReactNode }) {
  return (
    <details className="v2-repli">
      <summary>
        <span className="min-w-0">
          <span className="v2-repli-titre">{titre}</span>
          {detail && <span className="v2-repli-detail">{detail}</span>}
        </span>
        <span aria-hidden className="v2-lien v2-repli-geste" />
      </summary>
      {children}
    </details>
  );
}

function Pastilles({ noms }: { noms: string[] }) {
  const [toutes, setToutes] = useState(false);
  const caches = noms.length - MONTRES;
  return (
    <ul className="v2-pastilles">
      {(toutes ? noms : noms.slice(0, MONTRES)).map((n) => (
        <li key={n} className="v2-pastille">
          <span aria-hidden className="rk-chip-sq" />
          {n}
        </li>
      ))}
      {caches > 0 && (
        <li>
          <button type="button" aria-expanded={toutes} onClick={() => setToutes((v) => !v)} className="v2-pastille v2-pastille--geste">
            {toutes ? "replier" : `et ${caches} ${caches > 1 ? "autres" : "autre"}, voir tout`}
          </button>
        </li>
      )}
    </ul>
  );
}

export function Capot({ agent, service }: { agent: FicheAgent; service: Service }) {
  const { t } = useHeureMinute();
  const [lu, setLu] = useState<string | null>(null);
  const { valeur: c, avis } = useLecture<Definition>(service, "capot.lire", JSON.stringify({ agent: agent.nom }), "agent.change mission.change");
  if (!c) {
    return (
      <div className="v2-bientot">
        {avis ?? ""}
      </div>
    );
  }
  // Serveurs et skills arrivent avec le premier message. Un dossier sans règles laisse
  // `constate` faux pour toujours (vu le 29/12/2026) : c'est donc eux qu'on regarde.
  const attendu = !c.constate && c.mcp === null;
  const effort = libelleEffort(agent.jauge);
  return (
    <div role="region" aria-label="Sous le capot" tabIndex={0} className="v2-panneau">
      {lu && <Lecture key={lu} chemin={lu} service={service} onFermer={() => setLu(null)} />}
      {avis && <p role="alert" className="v2-capot-attente v2-refus">{avis}</p>}
      {attendu && <p className="v2-capot-attente">Claude Code dit ce qu'il a chargé à son premier message. La liste sera complète à ce moment-là.</p>}
      <Bloc titre="Ce que cet agent lit au démarrage" note="dans cet ordre">
        <ol className="v2-lus">
          {c.consigne && (
            <li>
              <Repli titre="La consigne de Berlioz" detail={`${c.consigne.split(/\s+/).length} mots`}>
                <p className="v2-capot-texte">{c.consigne}</p>
              </Repli>
            </li>
          )}
          {c.fichiers.map((f) => (
            <li key={f.chemin}>
              <div className="v2-lu">
                <span className="min-w-0">
                  <span className="v2-repli-titre">{nomFichier(f)}</span>
                  <span className="v2-repli-detail" title={f.chemin}>
                    {court(f.chemin)}
                    {f.taille !== null && ` · ${taille(f.taille)}`}
                  </span>
                </span>
                <button type="button" aria-label={`Ouvrir ${nomFichier(f)}`} onClick={() => setLu(f.chemin)} className="v2-lien">
                  ouvrir
                </button>
              </div>
            </li>
          ))}
        </ol>
        {c.fichiers.length === 0 && <p className="v2-rien">{attendu ? "Aucun fichier de règles trouvé dans son dossier." : "Aucun fichier de règles."}</p>}
      </Bloc>
      <Bloc titre="Branchements" note="serveurs MCP">
        {c.mcp === null ? (
          <p className="v2-rien">{APRES}</p>
        ) : c.mcp.length === 0 ? (
          <p className="v2-rien">Aucun.</p>
        ) : (
          <ul className="v2-pastilles">
            {c.mcp.map((s) => (
              <li key={s.nom} data-serveur={s.etat} className="v2-pastille">
                <span aria-hidden className={s.etat === "branche" ? "rk-chip-sq" : "rk-chip-sqh"} />
                {s.nom}
                <span>{s.etat === "branche" ? (s.outils === 1 ? "1 outil" : `${s.outils} outils`) : "en échec"}</span>
              </li>
            ))}
          </ul>
        )}
      </Bloc>
      <Bloc titre="Savoir-faire" note="skills">
        {c.skills === null ? <p className="v2-rien">{APRES}</p> : c.skills.length === 0 ? <p className="v2-rien">Aucun.</p> : <Pastilles noms={c.skills} />}
      </Bloc>
      <Bloc titre="Moteur">
        <dl className="v2-reperes">
          <div>
            <dt>Harnais</dt>
            <dd>
              {c.harnais.nom === "claude-code" ? "Claude Code" : c.harnais.nom} {c.harnais.version}
            </dd>
          </div>
          {agent.jauge?.modele && (
            <div>
              <dt>Modèle</dt>
              <dd>{agent.jauge.modele}</dd>
            </div>
          )}
          {effort && (
            <div>
              <dt>Effort</dt>
              <dd>{effort}</dd>
            </div>
          )}
          {c.lance && (
            <div>
              <dt>Lancé</dt>
              <dd>{moment(c.lance, t)}</dd>
            </div>
          )}
        </dl>
        {c.commande && (
          <Repli titre="Commande de lancement">
            <ul className="v2-commande">
              {motsDeCommande(c.commande, c.consigne).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </Repli>
        )}
        {c.reglages && (
          <Repli titre="Ce que Berlioz lui règle" detail={court(c.reglages.fichier)}>
            <p className="v2-etiquette">Permis sans demander</p>
            <ul className="v2-commande">
              {c.reglages.permissions.length ? c.reglages.permissions.map((p) => <li key={p}>{p}</li>) : <li>rien</li>}
            </ul>
            <p className="v2-etiquette">Moments que Berlioz écoute</p>
            <p className="v2-commande">{c.reglages.signaux.join(", ")}</p>
          </Repli>
        )}
      </Bloc>
    </div>
  );
}

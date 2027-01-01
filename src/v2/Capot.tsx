// Sous le capot : ce qui définit un agent, tel que son programme l'a chargé. En lecture
// seule. Les textes longs sont repliés : on lit la liste, on ouvre ce qu'on veut lire.

import { useState, type ReactNode } from "react";
import plaque from "@/assets/berlioz-orange.svg";
import { useHeureMinute } from "@/components/roster/Horloge";
import { libelleEffort } from "./agents";
import { nomFichier, taille, motsDeCommande } from "./capot-lecture";
import { court } from "./chemin";
import { dessinConnexion, dessinFichier, dessinSkill } from "./dessins";
import { Icone } from "./Icone";
import { Lecture } from "./Lecture";
import { moment } from "./mission";
import type { Capot as Definition, FicheAgent } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

const MONTRES = 6;
const APRES = "Known after its first message.";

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
          <Icone nom={dessinSkill(n)} taille={15} />
          {n}
        </li>
      ))}
      {caches > 0 && (
        <li>
          <button type="button" aria-expanded={toutes} onClick={() => setToutes((v) => !v)} className="v2-pastille v2-pastille--geste">
            {toutes ? "show less" : `${caches} more, show all`}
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
    <div role="region" aria-label="Under the hood" tabIndex={0} className="v2-panneau">
      {lu && <Lecture key={lu} chemin={lu} service={service} onFermer={() => setLu(null)} />}
      {avis && <p role="alert" className="v2-capot-attente v2-refus">{avis}</p>}
      {attendu && <p className="v2-capot-attente">Claude Code says what it loaded at its first message. The list will be complete then.</p>}
      <Bloc titre="What this agent reads at startup" note="in this order">
        <ol className="v2-lus">
          {c.consigne && (
            <li>
              <span className="v2-cadre-icone">
                <img src={plaque} alt="" width={22} height={22} />
              </span>
              <Repli titre="Instructions from Berlioz" detail={`${c.consigne.split(/\s+/).length} words`}>
                <p className="v2-capot-texte">{c.consigne}</p>
              </Repli>
            </li>
          )}
          {c.fichiers.map((f) => (
            <li key={f.chemin}>
              <span className="v2-cadre-icone">
                <Icone nom={dessinFichier(f.type)} taille={17} />
              </span>
              <div className="v2-lu">
                <span className="min-w-0">
                  <span className="v2-repli-titre">{nomFichier(f)}</span>
                  <span className="v2-repli-detail" title={f.chemin}>
                    {court(f.chemin)}
                    {f.taille !== null && ` · ${taille(f.taille)}`}
                  </span>
                </span>
                <button type="button" aria-label={`Open ${nomFichier(f)}`} onClick={() => setLu(f.chemin)} className="v2-lien">
                  open
                </button>
              </div>
            </li>
          ))}
        </ol>
        {c.fichiers.length === 0 && <p className="v2-rien">{attendu ? "No rules file found in its folder." : "No rules file."}</p>}
      </Bloc>
      <Bloc titre="Connections" note="MCP servers">
        {c.mcp === null ? (
          <p className="v2-rien">{APRES}</p>
        ) : c.mcp.length === 0 ? (
          <p className="v2-rien">None.</p>
        ) : (
          <ul className="v2-connexions">
            {c.mcp.map((s) => (
              <li key={s.nom} data-serveur={s.etat}>
                <span className="v2-cadre-icone">
                  <Icone nom={dessinConnexion(s.nom)} taille={19} />
                </span>
                <strong title={s.nom}>{s.nom}</strong>
                <span>{s.etat === "branche" ? (s.outils === 1 ? "1 tool" : `${s.outils} tools`) : "failed"}</span>
              </li>
            ))}
          </ul>
        )}
      </Bloc>
      <Bloc titre="Skills">
        {c.skills === null ? <p className="v2-rien">{APRES}</p> : c.skills.length === 0 ? <p className="v2-rien">None.</p> : <Pastilles noms={c.skills} />}
      </Bloc>
      <Bloc titre="Engine">
        <dl className="v2-reperes">
          <div>
            <dt>Runs on</dt>
            <dd>
              {c.harnais.nom === "claude-code" ? "Claude Code" : c.harnais.nom} {c.harnais.version}
            </dd>
          </div>
          {agent.jauge?.modele && (
            <div>
              <dt>Model</dt>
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
              <dt>Started</dt>
              <dd>{moment(c.lance, t)}</dd>
            </div>
          )}
        </dl>
        {c.commande && (
          <Repli titre="Start command">
            <ul className="v2-commande">
              {motsDeCommande(c.commande, c.consigne).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </Repli>
        )}
        {c.reglages && (
          <Repli titre="What Berlioz sets for it" detail={court(c.reglages.fichier)}>
            <p className="v2-etiquette">Allowed without asking</p>
            <ul className="v2-commande">
              {c.reglages.permissions.length ? c.reglages.permissions.map((p) => <li key={p}>{p}</li>) : <li>nothing</li>}
            </ul>
            <p className="v2-etiquette">Events Berlioz listens to</p>
            <p className="v2-commande">{c.reglages.signaux.join(", ")}</p>
          </Repli>
        )}
      </Bloc>
    </div>
  );
}

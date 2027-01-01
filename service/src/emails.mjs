// La boite aux lettres, en lecture seule : le nombre de non lus et les derniers objets, jamais le
// corps. La boite est ouverte par EXAMINE : le serveur lui-meme refuse alors toute modification.
import { ImapFlow } from "imapflow";
import { local } from "./agenda.mjs";
import { heure } from "./fichiers.mjs";
import { panne } from "./protocole.mjs";

const DELAI = 30_000;
const DERNIERS = 10;

function enClair(e) {
  const code = e.code ?? e.cause?.code;
  const detail = e.serverResponseCode ?? code ?? e.message;
  // Un serveur peut aussi repondre non parce qu'il est en panne (RFC 5530) : le mot de passe n'y est pour rien.
  if (e.authenticationFailed && e.serverResponseCode !== "UNAVAILABLE") {
    return panne("The mail server refused the sign-in.", { code: "refuse", conseil: "Check the user name, and use an app password, not your usual one.", detail, arret: true });
  }
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return panne("Berlioz can't find the mail server.", { code: "injoignable", conseil: "Check its name.", detail });
  if (["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ECONNRESET", "EPIPE", "NoConnection", "EConnectionClosed", "ClosedAfterConnectText", "ClosedAfterConnectTLS"].includes(code)) {
    return panne("Berlioz can't reach the mail server.", { code: "injoignable", conseil: "Check its name and its port.", detail });
  }
  if (/CERT|SSL|TLS|SELF_SIGNED/i.test(code ?? "")) return panne("The secure connection to the mail server failed.", { conseil: "Check its name and its port.", detail });
  if (/TIMEOUT|ETIMEDOUT/i.test(code ?? "") || e.message === "delai" || e.authenticationFailed) {
    return panne("The mail server isn't answering.", { code: "injoignable", conseil: "Try again in a few minutes.", detail });
  }
  return panne("Berlioz can't read this mailbox.", { conseil: "Try again in a few minutes.", detail });
}

export async function lireBoite({ hote, port, identifiant, mot_de_passe }) {
  // Toujours chiffre, sauf vers cette machine.
  const secure = !local(hote) || port === 993;
  const client = new ImapFlow({
    host: hote, port, secure, ...(secure ? {} : { doSTARTTLS: false }), logger: false,
    auth: { user: identifiant, pass: mot_de_passe }, connectionTimeout: DELAI, greetingTimeout: DELAI, socketTimeout: DELAI,
  });
  client.on("error", () => {}); // deja rendu par l'appel en cours
  let minuterie;
  const lire = async () => {
    await client.connect();
    const etat = await client.status("INBOX", { unseen: true });
    const { exists } = await client.mailboxOpen("INBOX", { readOnly: true });
    const derniers = [];
    if (exists) {
      for await (const m of client.fetch(`${Math.max(1, exists - DERNIERS + 1)}:*`, { envelope: true, flags: true })) {
        const de = m.envelope.from?.[0];
        derniers.unshift({
          de: de?.name || de?.address || "(unknown)", objet: m.envelope.subject || "(no subject)",
          heure: m.envelope.date ? heure(new Date(m.envelope.date)) : null, lu: m.flags.has("\\Seen"),
        });
      }
    }
    return { non_lus: etat?.unseen ?? 0, derniers };
  };
  try {
    return await Promise.race([lire(), new Promise((_, non) => { minuterie = setTimeout(() => non(new Error("delai")), DELAI); })]);
  } catch (e) {
    throw enClair(e);
  } finally {
    clearTimeout(minuterie);
    client.logout().catch(() => {}).finally(() => client.close());
  }
}

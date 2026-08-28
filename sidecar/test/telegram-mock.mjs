// Serveur Telegram MOCKE. Aucun octet ne sort vers api.telegram.org.
// Injecte dans le supervisor via ROSTER_TG_TRANSPORT.
//
// L'etat vit dans un fichier JSON partage (le supervisor est un autre
// process) : le harnais y depose les updates a servir et y lit les appels
// effectues.

import fs from "node:fs";

const STATE = process.env.ROSTER_TG_MOCK_STATE;

function read() {
  return JSON.parse(fs.readFileSync(STATE, "utf8"));
}

function write(s) {
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2) + "\n");
}

export function makeTransport(token) {
  return async (method, params) => {
    const s = read();
    s.calls.push({ method, params, ts: Date.now() });

    // Panne programmee : { fail: {method, code, description, once} }
    if (s.fail && s.fail.method === method) {
      const err = new Error(s.fail.description || "mock failure");
      err.code = s.fail.code;
      if (s.fail.once) delete s.fail;
      write(s);
      throw err;
    }
    // Crash programme APRES l'appel (T3bis) : le mock enregistre puis tue.
    const crashAfter = s.crash_after === method;

    let result;
    if (method === "getMe") {
      // first_name = le nom d'AFFICHAGE, reflet de setMyName (defaut sinon).
      // Le @username reste fige (comme chez Telegram : fige a vie).
      result = {
        id: 42,
        is_bot: true,
        username: "roster_test_bot",
        first_name: s.bot_name ?? "Roster Test Bot",
      };
    } else if (method === "setMyName") {
      // Le nom d'affichage change REELLEMENT dans l'etat du mock : un getMe
      // ulterieur le refletera (c'est la mesure qui prouve le changement).
      s.bot_name = params.name;
      result = true;
    } else if (method === "getManagedBotToken") {
      // Managed Bots : rend un token enfant factice DERIVE de l'user_id (le param
      // prouve live). On trace l'appel pour que le vecteur asserte la recuperation.
      result = `9${params.user_id}:CHILD-TOKEN-MOCK`;
      s.managed_token_calls = (s.managed_token_calls ?? []).concat([params.user_id]);
    } else if (method === "getUpdates") {
      const from = params.offset ?? 0;
      result = (s.updates ?? []).filter((u) => u.update_id >= from);
      s.served = (s.served ?? 0) + result.length;
    } else if (method === "sendMessage") {
      s.next_message_id = (s.next_message_id ?? 1000) + 1;
      result = { message_id: s.next_message_id, chat: { id: params.chat_id } };
      s.sent = (s.sent ?? []).concat([
        {
          chat_id: params.chat_id,
          text: params.text,
          message_id: s.next_message_id,
          reply_markup: params.reply_markup ?? null,
        },
      ]);
    } else if (method === "answerCallbackQuery") {
      result = true;
      s.answers = (s.answers ?? []).concat([
        {
          callback_query_id: params.callback_query_id,
          text: params.text ?? null,
          show_alert: params.show_alert ?? false,
        },
      ]);
    } else if (method === "getFile") {
      // Metadata fichier : un file_path synthetique derive du file_id. Le
      // telechargement des octets passe par le fileTransport injecte (separe),
      // pas par ce transport. Sert l'affichage photo des vecteurs, zero reseau.
      result = { file_id: params.file_id, file_path: `files/${params.file_id}.jpg` };
    } else if (method === "setMessageReaction") {
      result = true;
      s.reactions = (s.reactions ?? []).concat([
        { chat_id: params.chat_id, message_id: params.message_id, reaction: params.reaction },
      ]);
    } else if (method === "editMessageText") {
      result = { message_id: params.message_id, text: params.text };
      s.edits = (s.edits ?? []).concat([
        {
          chat_id: params.chat_id,
          message_id: params.message_id,
          text: params.text,
          reply_markup: params.reply_markup ?? null,
        },
      ]);
    } else {
      result = {};
    }
    write(s);
    if (crashAfter) {
      // simule une coupure brutale du process apres l'effet de bord reseau
      process.exit(99);
    }
    return result;
  };
}

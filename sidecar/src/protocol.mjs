// Framing JSON-lines partage par le supervisor (stdio) et les tests.
// Une ligne = un objet JSON. Requetes: {id, method, params}. Reponses:
// {id, ok, result|error}. Events pousses: {event, params}.

import readline from "node:readline";

export function readJsonLines(stream, onMessage, onError) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (e) {
      onError?.(new Error(`ligne non-JSON ignoree: ${trimmed.slice(0, 120)}`));
      return;
    }
    onMessage(msg);
  });
  return rl;
}

export function makeWriter(stream) {
  return (obj) => {
    stream.write(JSON.stringify(obj) + "\n");
  };
}

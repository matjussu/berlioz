# Berlioz

**A desktop window to run a team of Claude Code agents.**

Berlioz does not replace Claude Code. It starts real Claude Code sessions, keeps them running, reads what they signal, and files what they produce. You talk to each agent in its own real terminal; Berlioz is the layer above: who is working, who is waiting for you, what each mission is about, and what was done.

![Home: every agent that is on, sorted by what needs you first](docs/v2/images/1-accueil.png)

> Status: version 0.1.0, in private use on Linux. Nothing is published yet: no release, no prebuilt archive. See [What is proven and what is not](#what-is-proven-and-what-is-not).

## What you get

- **Home.** Every agent that is on, sorted by attention: waiting for you, interrupted, working, ready. Each line shows the project, the goal, and ten minutes of activity. A question asked by an agent is shown in full, with a Reply button.
- **The agent sheet.** The real Claude Code terminal, untouched, with the model, effort and context read from outside. Paste an image, change the model, turn the agent off, start teammates.
- **The mission sheet.** Goal, tasks, teammates, log and final report. The agent writes it; Berlioz checks it at the end of every turn and asks for what is missing.
- **Graph and schedule.** Who works for whom, who wrote to whom, and what each agent has to do, is doing, or is waiting on you for. Read-only: agents move their own tasks.
- **Projects.** A project is a folder. Berlioz keeps its state in `<project>/.berlioz/`: where things stand, what is left, past missions and their reports.
- **Automations.** One sentence ("every weekday at 9, ask the main agent for a summary of my emails"); Berlioz shows what it understood and you confirm.
- **Today.** Calendar (private calendar link), unread emails (IMAP, app password kept in the system keychain) and notes, above the list of agents.

| | |
|---|---|
| ![An agent and its real terminal](docs/v2/images/2-fiche-terminal.png) | ![The mission sheet, written by the agent](docs/v2/images/3-mission.png) |
| ![The graph](docs/v2/images/4-graphe.png) | ![A project](docs/v2/images/5-projet.png) |

## How it works

Four pieces:

1. **The window** (Tauri and React). A view, nothing more. Close it and nothing stops.
2. **The service** (Node, always on). It starts each Claude Code in a terminal it keeps, receives its signals, holds the agent and mission records, applies the rule on who may write to whom, fires automations, and brings agents back after a restart by resuming their conversation.
3. **Real Claude Code sessions**, unmodified. Berlioz passes its own settings with `--settings` (hooks for signals, status line) and never writes in `~/.claude/`.
4. **Files.** All state is in readable files: no database. Mission sheets are Markdown, everything else is JSON.

Three kinds of agents:

- **The main agent**: one, permanent. It keeps shared memory and is told when a mission opens and closes.
- **Work agents**: one per mission, in a project. You open one and your first message becomes its mission.
- **Teammates**: started by a work agent, for that mission only. They talk to it, not to you.

You can also keep other **permanent** agents (a watch, a writer) that talk to each other and to work agents.

Agents write to each other with Claude Code's own `SendMessage`. Berlioz checks every message against one rule (a teammate writes to its work agent, a work agent to its teammates and to permanent agents) and refuses the rest with a sentence the agent can act on.

The service talks to an agent through five gestures: start, resume, type in the terminal, receive a signal, turn off. Claude Code is the first harness behind that seam; others can be added without touching the rest.

## Install

Requirements:

- Linux (x64) or macOS.
- [Claude Code](https://code.claude.com) 2.1.232 or later, logged in.
- Node 22 or later, unless you build the archive that carries its own.
- On Linux, WebKitGTK 4.1 (the installer names the package to install if it is missing).

No prebuilt archive is published yet. Build one from this repository, then install it:

```sh
pnpm install
(cd service && pnpm install)
node packaging/build.mjs --with-node        # builds the window and writes packaging/out/
sh packaging/out/install.sh packaging/out/berlioz-linux-x64-with-node.tar.xz
```

Building the window needs Rust and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/).

The installer never asks for `sudo`. It puts the application in `~/.local/share/berlioz/`, the `berlioz` command in `~/.local/bin/`, and an entry in your applications menu (on a Mac: an application in `~/Applications`). Running it again updates Berlioz and keeps your agents, missions and settings.

```sh
berlioz                  # open the window
berlioz start            # start the service without the window
berlioz status
berlioz stop             # agents pick up their conversation at the next start
berlioz diagnostic       # what Berlioz needs and what it finds
berlioz session install  # start when you log in (off by default)
berlioz uninstall
```

Berlioz keeps its own data in `~/Berlioz/` (set `BERLIOZ_HOME` when you install to choose another folder).

## Your Claude Code setup stays yours

An agent started by Berlioz is a Claude Code session like any other of yours: it loads your user settings, your plugins, your MCP servers, your `CLAUDE.md` files, and it uses your account.

- **Trust.** The first time an agent opens in a folder, Claude Code asks whether you trust that folder. You answer in the terminal; Berlioz never answers for you.
- **MCP servers from a `.mcp.json`.** Claude Code asks which ones to start. To refuse one for every Berlioz agent, list it in `~/Berlioz/berlioz.json`: `"disabled_mcp_servers": ["server-name"]`.
- **Plugins.** To turn one off for every Berlioz agent, without changing your other sessions: `"disabled_plugins": ["plugin@marketplace"]`. Useful for a plugin that must run in one place only, such as a chat bridge. `berlioz diagnostic` lists any key it doesn't know in that file, in case of a typo.
- **Remote access.** If your account turns it on for every session, each Berlioz agent also shows up in the Claude app under its name. Berlioz does not change that setting.

## Development

```sh
pnpm install && (cd service && pnpm install)

node service/bin/berlioz-service.mjs     # the service, in the foreground (BERLIOZ_HOME, BERLIOZ_PORT)
pnpm dev:v2                              # the window in a browser, on port 1421
pnpm build:window                        # the native window

(cd service && npm test)                 # unit tests of the service
pnpm test:v2                             # unit tests of the window
```

`service/recette/` holds end-to-end checks that start real Claude Code sessions in a throwaway folder: the base (`socle.mjs`), missions, projects, automations, installation, a full visit of the native window on a virtual screen, and failure cases (out of memory, network down, damaged files). Each one prints what it checked and cleans up after itself. Several can be sabotaged on purpose (`RECETTE_SABOTAGE=...`) to show that they turn red when the behaviour is broken.

The contract between the window, the service and the agents is in [`docs/v2/CONTRAT.md`](docs/v2/CONTRAT.md): file formats, signals, verbs, and for each mechanism whether it was tried or only read in the documentation. The framing of version 1 is in [`docs/v2/CADRAGE.md`](docs/v2/CADRAGE.md).

A note on language: the interface is in English. So are the files you edit, the headings of the mission sheet and the messages Berlioz types to agents; agents write and answer in your language. The code, its comments, the contract and the end-to-end checks are in French.

## What is proven and what is not

Tried, with real Claude Code sessions (2.1.358), by the checks in `service/recette/`:

- An agent runs in its terminal, survives the window being closed, and resumes its conversation after the service restarts.
- Its state is read from outside: on, working, done, waiting for you, interrupted, off.
- A work agent fills in its mission sheet, starts teammates, gets their answers, and writes its report when the mission is closed.
- Messages between agents follow the rule; a refused message is not delivered.
- Install, update and uninstall on Linux and on an Intel Mac, with no `sudo` and nothing written in `~/.claude/`.
- A server or a plugin refused in `berlioz.json` does not start for any Berlioz agent.

Not tried yet:

- A full reboot of the machine with agents on.
- A mission that lasts several hours, and real usage limits on a Berlioz agent.
- Ten or more agents at once (about 350 MB of memory per agent was measured).
- Apple Silicon, and the Mac since the interface moved to English.
- Claude Code versions other than 2.1.358.
- A screen reader.
- Other harnesses than Claude Code.

## Where it comes from

Berlioz started as an application that drove agents through the Claude Agent SDK and drew its own conversation view. That version is kept under the tag `v1-sdk`. This one keeps the design and the ideas, and changes the core: the agents are real Claude Code sessions in real terminals.

## License

[MIT](LICENSE). You can use, change and redistribute Berlioz, including commercially, as long as the copyright notice stays with it.

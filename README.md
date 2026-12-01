<p align="center"><img src="https://img.shields.io/badge/Paseo%20Projects-Projects%20for%20Paseo-2ea44f?style=flat-square&labelColor=24292f" alt="Paseo Projects | Projects for Paseo" /></p>

<h3 align="center">Run a whole project across your coding agents without handing each one its task or keeping track of who is doing what</h3>

<p align="center">Paseo Projects lets you run a larger piece of work on the Paseo daemon when one agent isn't enough and managing five by hand is a job in itself. You talk to one coordinator agent. It starts a separate agent for each task on its own branch, gives every one of them the same goal, instructions and memory, and a board in the Paseo app shows you which threads need you, which are ready for review and which are still working.</p>

<p align="center"><sub>✓&nbsp;Free,&nbsp;MIT&nbsp;licensed &nbsp; ✓&nbsp;Runs&nbsp;on&nbsp;your&nbsp;machines,&nbsp;no&nbsp;hosted&nbsp;service &nbsp; ✓&nbsp;Node.js,Node&nbsp;22+,&nbsp;Paseonbsp;Paseo&nbsp;0.13.2+</sub></p>

<p align="center"><sub>A port of <a href="https://github.com/eliasstravik/herdr-projects">herdr-projects</a> from Herdr to Paseo. Same project folders, same coordinator and thread model, so a herdr-projects root can be taken over in place.</sub></p>

<br />

## Keep one conversation going while the work happens in parallel

The coordinator never does the work itself, so it's always free to answer you. Each task runs in its own thread: a separate Paseo agent in its own git worktree and branch, in the repository's main checkout, or in its own folder when there's no repository. You read reports and answer the threads that need you instead of briefing every agent yourself.

## What Paseo gives it

| herdr-projects | paseo-projects |
|---|---|
| coordinator pane | a Paseo agent in the project folder, labelled `project=<slug>, role=coordinator` |
| thread pane and worktree | a Paseo agent in a Git worktree registered and created by `pp`, branch `pp-<slug>-t-NNNN-<title>` |
| reading the pane, sending keys | Paseo's structured permission requests: `thread permissions`, `allow`, `deny` |
| typing a prompt | `send` with `steer`, so a busy agent gets it inside its current turn |
| SSH machines | remote Paseo daemons (`machines.<name>.url`), plus `ssh` to copy reports home |
| the `prefix+a` popup | a board in the Paseo app sidebar with the same six tabs |

## Tell the coordinator what you want. See which thread needs you on the board.

### 📈 See every thread at a glance

The board (the Tasks icon at the top of the Paseo sidebar) has six tabs: threads, tasks, inbox, routines, settings and memory. Threads are grouped by what needs you first: waiting for you, ready for review, ready to merge, working, idle, resolved. Each shows its own progress line and its list of next steps. Every button on the board runs one `pp` command, so the board can do nothing the CLI can't. Settings are edited in place: tap a row and pick a value. The choices come from Paseo: the installed providers with their models, thinking levels and modes, and the repositories Paseo knows. Only names, goals and descriptions are typed.

### ⚡ Stop briefing every agent yourself

Say what you want once. The coordinator proposes threads and waits for your go-ahead, then each thread starts from a brief with the project's goal, your standing instructions, the project's memory and its task, on the profile you pick (Claude Code, Codex, OpenCode or any provider Paseo runs). Lessons a thread reports under `## Remember` flow back into memory for the next one.

### 💬 Know when a thread needs an answer

Agents report their own progress, so a thread that asked you something shows `needs you` even when it looks idle. A background ticker copies reports home, writes inbox items when a thread changes state, follows pull requests (failing checks and review comments go back to the thread; `pr_checks = false` ignores CI results), resolves a thread when its pull request is merged, runs routines, and nudges the coordinator when its inbox has something new.

A successful `pp thread resolve` from the PP project directory keeps its inbox record without nudging the coordinator again. Automatic resolutions and cleanup problems can still nudge it.

For a review thread, pass `--reviews <GitHub PR URL>` to `pp thread start` or add `Reviewed-PR: <URL>` in the first paragraph of its report. The flag takes precedence. The ticker reads the reviewed PR's state independently of the thread's own PR. It resolves a finished review after merge and writes one inbox reminder if the PR closes without merging. Cleanup removes an empty review branch once its worktree is safely gone and the branch still points to the commit recorded at creation. Branches with their own commits or an unknown starting point are kept, as are worktrees explicitly marked for retention.

### 🔁 Pick up where an agent left off

Every agent's provider session is recorded. `pp open` brings back a coordinator on its last session, and `pp thread restart` brings back a thread on its own, so closing the app or the daemon doesn't lose a conversation.

## Open your first project in three steps

<table>
<tr>
<td align="center" valign="top" width="33%"><h3>1️⃣</h3><b>Install</b><br /><sub>Clone this repository, run <code>npm install</code>, start the daemon with <code>paseo start</code>, and add the board with <code>paseo plugin install ./plugin</code>. Optionally link <code>pp</code> onto your path with <code>npm link</code>.</sub></td>
<td align="center" valign="top" width="33%"><h3>2️⃣</h3><b>Create and open a project</b><br /><sub>Run <code>pp new billing --name "Billing" --repo ~/dev/app</code>, then <code>pp open billing</code>. A coordinator agent starts in the project's folder and the ticker starts with it.</sub></td>
<td align="center" valign="top" width="33%"><h3>3️⃣</h3><b>Tell it what you want</b><br /><sub>Talk to the coordinator in the Paseo app. It suggests threads, you say go ahead, and the board shows each thread's state as it works.</sub></td>
</tr>
</table>

```sh
git clone https://github.com/ayamir/paseo-projects && cd paseo-projects
npm install
paseo start                                   # local daemon at ws://127.0.0.1:6767/ws
paseo plugin install ./plugin                 # the board
node bin/pp.mjs new billing --name "Billing" --goal "Ship invoices" --repo ~/dev/app
node bin/pp.mjs open billing                  # coordinator + ticker
```

`pp help` lists every command.

## Commands you'll use

```sh
pp list                                       # every project and what needs you
pp context <slug>                             # the coordinator's digest
pp thread start <slug> --title T --task-file brief.md [--repo PATH] [--kind worktree|ovnfs|tab|checkout] [--profile P]
pp thread attach <slug> <agent-id>            # register an imported Codex or Claude Code session
pp thread list <slug>                         # grouped by what needs you
pp thread prompt <slug> <id> --text "…"       # steer a thread
pp thread permissions|allow|deny <slug> <id>  # answer its permission requests
pp thread restart <slug> <id> [--fresh]       # bring it back on its old session
pp thread resolve <slug> <id>                 # report copied home, then cleanup (docs/cleanup.md)
pp thread cleanup <slug> <id> [--dry-run]     # retry or preview cleanup (never deletes OVNFS)
pp thread delete-checkout <slug> <id> [--resource NAME] # explicitly delete one eligible managed OVNFS checkout
pp ticker start|stop|status
pp doctor [--fix]
```

**Thread kinds for `pp thread start`**

- `worktree` (the default with `--repo`): its own worktree and branch.
- `ovnfs` (opt-in, local): its own branch in an [OVNFS](https://github.com/stencil-hq/ovnfs) checkout. Requires the v0.12.0 CLI and daemon, `--repo`, and a local Paseo daemon. `--base` selects a Git revision and defaults to `HEAD`. Explicit deletion checks the checkout ID and last-change time. See [OVNFS setup and cleanup](docs/cleanup.md#ovnfs-checkout).
- `checkout`: the repository's main checkout, shared with you.
- `tab` (the default without `--repo`): its own folder, `threads/<id>/`. With `--repo` it still shows under that repository's project in the Paseo sidebar. Good for research that reads the code and writes nothing.

For example, `pp thread start demo --title "Fix tests" --task-file brief.md --repo /path/to/repo --kind ovnfs` opens an OVNFS checkout and attaches a directory workspace to the source repo's Paseo project when it is registered. Restart reuses the checkout. The OVNFS mount must stay available to the local Paseo daemon and ticker. See the [OVNFS cleanup rules](docs/cleanup.md#ovnfs-checkout).

### Continue an imported session

After importing a Codex or Claude Code session into Paseo, find its Paseo Agent ID with `paseo ls --global --json`. Give that ID to the coordinator or run `pp thread attach <slug> <agent-id>`. Add `--machine <name>` for a daemon you configured in PP. Running the same command again returns the assigned thread number.

PP keeps the existing Agent, workspace, working directory and conversation. The thread appears in the coordinator's context and on the board. Its first `pp thread prompt` includes the brief location. `pp thread restart` picks up the saved session in its original workspace by default. Resolution copies the report and library home and archives the Agent. The workspace and checkout remain under their original ownership.

## Get your questions answered

### Where does my project live?

In the root set by `root` in `config.json` (default `projects/` in this repository; `--root` or `PP_ROOT` override it). Each project is a folder: `PROJECT.md` for your settings and standing instructions, `AGENTS.md` and `CLAUDE.md` for priming the coordinator, `MEMORY.md` and `memory/` for what it remembers, `TASKS.md` for the task list it keeps for you, `routines/`, `inbox/`, `uploads/` for files you give the threads, `threads/` for thread records and reports, and `library/` for files threads produced. `config.json` holds profiles, defaults, safety settings and machines; no agent edits it.

### What does only a person do?

Commands that widen what agents may do refuse unless they run at a terminal: `pp safety set|yolo`, `pp routine approve`, and `pp profile add|edit|remove|allow|default`. The board can change these too: on macOS it opens a system dialog naming the exact command, and the change happens only when you click Allow. An agent calling the board's RPC itself only raises that dialog. Project settings (`pp set`) change straight from the board.

### What are profiles?

A named launch config in `config.json`: a provider and model (`claude/claude-opus-5-5`), a mode, a thinking level and the mode that skips permission prompts. Like herdr-projects, the built-in profiles are the providers installed and signed in here, as the local Paseo daemon reports them. `migrate-herdr` brings herdr-projects' profiles and defaults over as they are. The coordinator picks a profile for each thread; you choose which ones it may pick with `pp profile allow`.

```sh
pp profile add reviewer --provider claude/claude-opus-5-5 --thinking high --description "Hard reviews"
pp profile default thread reviewer
pp profile allow billing thread reviewer sonnet
pp profile edit sonnet --reviewer reviewer   # reviews of sonnet threads' PRs default to reviewer
```

`pp thread start --reviews <PR URL>` without `--profile` runs on the `reviewer` of the profile the PR's own thread ran on; with no such thread or field it falls back to `thread_profile`.

### What if the safety settings aren't enough?

They are soft. By default the coordinator proposes threads and waits (until you turn on yolo), thread agents keep their normal permission prompts, and routines may not run shell commands until you enable them and approve each command at a terminal. But agents have a shell: one that runs with permission prompts skipped can edit those files, and whatever reaches memory is repeated in every later brief.

### I use herdr-projects. Can I switch?

Yes. `node bin/cutover-herdr.mjs [HERDR_ROOT] --dry-run` shows what it would do; without `--dry-run` it stops both tickers (`--wait` waits until no pane is mid-turn), makes the herdr root this tool's root and converts its projects in place (herdr's own state files move to `.state/herdr/`), closes the herdr panes, then opens each coordinator and restarts each open thread on its old Claude session. `pp migrate-herdr` copies projects instead. Remove the herdr-projects hooks from `~/.claude/settings.json` yourself afterwards.

### Does it send my project to a hosted service?

No. A project is a folder on your machine, `pp` talks to your own Paseo daemons, and reports come home over your own SSH. Your agent CLI still uses its own service as usual.

### Will it touch my branches or worktrees on its own?

Cleanup copies the report and library home at resolve. After a thread resolves, PP can reclaim its verified local or SSH Git worktree with `git worktree remove --force`, including dirty files and submodules. PP honors explicit holds and protects dependencies and nested mounts. OVNFS checkouts require `pp thread delete-checkout`. Legacy cleanup can remove individual declared paths and their verified Codebase Memory indexes. A merge-triggered resolve can also remove an eligible local Git branch. See [docs/cleanup.md](docs/cleanup.md).

### What is known not to work yet?

- Restoring and importing agents uses Paseo's internal daemon client; recheck it after an SDK upgrade.
- A root reached through a symbolic link (`/tmp` on macOS) does not find the last Claude session on restart.

## More

- [docs/README.zh-CN.md](docs/README.zh-CN.md): the full notes in Chinese (ticker, sessions, cutover, thread groups, board).
- `skill/COORDINATOR.md` and `skill/THREAD.md`: what the coordinator and each thread are told.
- [pp-backend](skill/pp-backend/SKILL.md): choose a working-copy backend for a thread based on the task and its cache needs.
- `skill/autoproject/`: a reviewed improvement loop the coordinator can run.
- `npm test` runs the logic tests; no daemon needed.

Paseo Projects is free and [MIT licensed](LICENSE). It is a port of [herdr-projects](https://github.com/eliasstravik/herdr-projects) by Elias Stravik.

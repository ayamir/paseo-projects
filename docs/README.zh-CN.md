# paseo-projects

herdr-projects 的项目模型（coordinator + threads + inbox + ticker），跑在 Paseo 上：每个 coordinator 和 thread 都是一个 Paseo agent，worktree、权限请求、模型和远程机器都由 Paseo daemon 提供。

## 快速开始

```sh
npm install                       # @getpaseo/client
paseo start                       # 本地 daemon（ws://127.0.0.1:6767/ws）
node bin/pp.mjs new myproj --name "My Project" --goal "…" --repo /abs/path/to/repo
node bin/pp.mjs open myproj       # 启动 coordinator 和常驻 ticker
```

之后在 Paseo app 里和 coordinator 对话（或用 `paseo send <id> "…"`）。由 coordinator 开线程、转发跟进、回答线程的权限请求，并维护 `TASKS.md` 和记忆。`pp help` 列出全部命令。

## 模型

| herdr-projects | paseo-projects |
|---|---|
| coordinator pane | Paseo agent，cwd 为项目目录，labels `project=<slug>, role=coordinator` |
| thread pane + worktree | `pp` 登记并创建 Git worktree，Paseo agent 在其中运行，labels `role=thread, thread=t-NNNN`，分支 `pp-<slug>-t-NNNN-<title>` |
| `thread read` / `thread keys` | `thread permissions` / `thread allow` / `thread deny`（Paseo 的结构化权限请求） |
| 粘贴 brief | brief 写入 `<worktree>/.paseo-project/<slug>-<id>/brief.md`，并发送一行启动提示 |
| `prompt` 打字回车 | `send`，使用 `activeTurnBehavior: "steer"`（忙时插入当前回合） |
| herdr session / SSH machine | 本地 daemon / `config.json` 的 `machines.<name>.url`（Paseo daemon）+ `ssh`（拷贝报告用） |
| profiles (config.toml) | `config.json` 的 `profiles`：`provider`、`mode`、`thinking`、`yolo_mode` |

项目目录与 herdr 相同：`PROJECT.md`（`+++` 设置 + 指令）、`AGENTS.md`/`CLAUDE.md`、`MEMORY.md`、`memory/`、`TASKS.md`、`routines/`、`threads/`、`inbox/`、`library/`、`uploads/`、`scratch/`、`.state/`。

## Ticker

`pp ticker start|stop|status|run`。每个 root 一个常驻进程，`pp open` 会自动启动它，日志写在 `<root>/.ticker.log`。它每 15 秒执行一遍，做这些事：

- 把线程报告拷回 `threads/<id>.md`；
- 根据状态变化写 inbox 条目：等你处理、新报告、待合并、空闲；
- 每 120 秒跟进 PR，并触发 `on = "pr"` routine。`pp set <slug> pr_checks false`（看板设置里也能改）关掉 CI 检查：失败的 check 不再写 inbox、不发通知、不触发 `checks-failed` routine，review 和合并照常跟进；
- 合并后和空闲超过 `auto_resolve_days` 的线程自动 resolve，并按 [cleanup.md](cleanup.md) 检查回收条件。本机托管 Git worktree 只有在独立核对保全证据后才会回收；SSH 托管 worktree 经已配置的连接做同等检查：先把保全证据传回本机独立校验，再在远端重检并用非强制 `git worktree remove` 回收，不删 SSH 分支；这条路径还没有在真实 SSH 主机和 Linux 上跑过；OVNFS checkout 只接受单独显式删除。只有兼容的历史清理流程才单独清理声明丢弃的路径和已核实移除路径下的 Codebase Memory 索引。线程所在机器的 Paseo daemon 不答时跳过它：agent 是否还在工作是未知的，不算空闲；
- 运行定时 routine。命令型 routine 需要用户在终端执行 `pp routine approve`；
- coordinator 空闲 60 秒后，用 `[pp inbox] …` nudge 它。从项目目录执行 `pp thread resolve` 且无清理问题时，只保留 `resolved` 收件箱记录，不再重复提醒；后台自动 resolve 或清理有问题时仍然提醒。

派复审线程时给 `pp thread start` 加 `--reviews <GitHub PR URL>`，也可以在报告首段写 `Reviewed-PR: <URL>`。两处都有时以启动参数为准。ticker 单独读取被审 PR 的状态。合并且复审线程完成后自动 resolve，关闭未合并时只写一次 inbox 提醒。worktree 安全移除后，只有分支仍在创建时的提交才会删除。分支有自己的提交、无法验证起点，或 worktree 声明保留时，清理会写明保留原因。

## 接续会话

在 Paseo 导入 Codex 或 Claude Code 会话后，用 `paseo ls --global --json` 查它的 Paseo Agent ID。把 ID 交给 Coordinator，或运行 `pp thread attach <slug> <agent-id>`。接管已在 PP 配置的远程 daemon 的会话时加 `--machine <name>`。重复接管会返回已有的 `t-NNNN`。

接管沿用原 Agent、工作区、工作目录和对话。线程会出现在 `pp context` 和看板上。第一次用 `pp thread prompt` 跟进时，PP 会附上 brief 的位置。`pp thread restart` 默认在原工作区恢复这段会话。Resolve 会拷回报告和交付物并归档 Agent，原工作区和 checkout 继续保留。

ticker 会把每个 agent 的 provider session id 记进线程记录（`session`）和 `.state/coordinator.json`。agent 被归档或关掉之后：

- `pp thread restart <slug> <id>`：用 Paseo 的 `importAgent` 接回原 session，再设上 profile 的 model 和 mode。`--fresh` 新开会话。worktree 已经没了时只能新开。
- `pp open <slug>`：coordinator 不在时接回它上次的 session。`--fresh` 或 `--profile` 新开会话。
- 从 herdr 迁来的项目：`migrate-herdr` 把 herdr coordinator 的 session（`.state/coordinator.json` 的 `agent_session`）和每个线程 pane 的 Claude session（线程 cwd 对应的 Claude 目录里最新的那个，checkout 线程除外）记下来，所以 `pp open` 和 `thread restart` 直接接回，不用再给 `--session`。Claude 只在 cwd 对应的目录里找 session，所以接回前会把 session 文件**复制**到新 cwd 的目录，原文件保持不变。从 herdr 接回的 coordinator 会先收到一条提示：herdr 命令不能再用，请先执行 `pp skill`。一定要先在 herdr 里关掉对应的 pane，否则两边会同时写同一个 session。
- `pp thread restart <slug> <id> --session latest|<id>`：手动指定 session。`latest` 取 `~/.claude/projects/<cwd>/` 里最新的 Claude session。

`importAgent` 是 Paseo 的内部 API（`@getpaseo/client/internal/daemon-client`），升级 SDK 后要复查。

## 从 herdr 切换

切换后，PP 的 root 就是 `~/.herdr-projects`，直接用 HP 原来的项目目录，不再拷贝。`node bin/cutover-herdr.mjs [HERDR_ROOT] [--dry-run] [--yes] [--wait]` 按下面的顺序做：

1. 停掉 herdr-projects 和 pp 两边的 ticker。加了 `--wait` 时，等到没有 pane 在工作再往下做，每 15 秒重新扫一次，期间新开的线程也算在内。如果 herdr 的 ticker 被重新拉起，脚本就中止。
2. 把 `config.json` 的 `root` 设成 HP 的 root，然后执行 `migrate-herdr`。root 和 HP 的 root 相同时，`migrate-herdr` 就地转换：
   - 两边同名、内容不同的 HP 文件移到 `<项目>/.state/herdr/`：`AGENTS.md`、`CLAUDE.md`、`.state/coordinator.json`、`ticker.json` 等。
   - 每个 `threads/t-NNNN.toml` 旁边写一个 `.json`，`.toml` 保留。
   - session 优先从还开着的 pane 读取（`herdr pane get` 的 `agent_session`），读不到再取 Claude 目录里最新的。所以这一步要在关 pane 之前做。
   - `TASKS.md`、`MEMORY.md`、`memory/`、`inbox/`、报告等原样使用。
3. 关闭 herdr 里各项目的 coordinator pane 和未完成线程的 pane。只关 cwd 和记录一致的 pane，不关运行脚本的那个 pane。
4. 对每个项目执行 `pp open`，对每个未完成的线程执行 `thread restart`。cwd 没有变，所以直接接回原来的 Claude session。线程的报告目录从 `.herdr-project/` 换到 `.paseo-project/`，restart 时会把旧报告复制过去。

先用 `--dry-run` 看看会关哪些 pane。不加 `--wait` 时，正在工作的 pane 会丢掉当前这一轮。不加 `--yes` 时，要在终端里确认一次。`~/.claude/settings.json` 里 herdr-projects 的 hook 要你自己删掉。

想退回 HP：把 `.state/herdr/` 里的文件移回原处，删掉 `threads/*.json`，再去掉 `config.json` 的 `root`。

## Profile

profile 存在 `config.json`。下面这些命令只能由人在终端执行，coordinator 只能用 `pp context` 列出的名字：

- `pp profile add reviewer --provider claude/claude-opus-5-5 --thinking high --description "难的评审"`：新建。`edit` 只改给出的字段，空值（`--mode ""`）清掉该字段。`--reviewer <name>` 指定这个 profile 的线程所开 PR 的默认复审 profile：`pp thread start --reviews <PR URL>` 不带 `--profile` 时，用 PR 所属线程的 profile 的 `reviewer`；找不到线程或没设时回到 `thread_profile`。
- `pp profile remove <name>`：如果 defaults、allow-list、别的 profile 的 `reviewer` 或某个项目的 `thread_profile`/`coordinator_profile` 还在用它，就拒绝。
- `pp profile allow <slug>|--global thread|coordinator <名字...>`：限定可用的 profile。不给名字表示都可以，`default` 表示继承上一级。
- `pp profile default thread|coordinator <name>`：新项目的默认值。已有项目用 `pp set <slug> thread_profile <name>` 改。
- 内置 profile 和 HP 一样，只列出本机已安装并登录的 provider（以 Paseo daemon 的报告为准）。`migrate-herdr` 会把 HP 的 profile 和默认值原样搬过来，`config.json` 里已有的同名项不会被覆盖。
- `pp profile list [--project <slug>]`、`pp profile resolve [name] [--project <slug>]`：查看 profile，以及它启动时用的 agent 配置（JSON）。

## 线程分组

优先级从高到低：

1. 等你处理：启动失败或超时、agent 不在且没有报告、agent 出错、权限请求挂起超过 30 秒、线程自报 `Waiting for you`。
2. 待评审：有未 ack 的新报告，或者 PR 已开。
3. 待合并：PR 已批准。
4. 进行中。
5. 空闲。
6. 已解决。

线程用 `pp report --percent N --activity '…'` 自报进度（brief 里给出了带 `--thread` 的完整命令）。

## 看板

在 Paseo 侧栏顶部点 Tasks 图标打开。看板有 6 个 tab，和 HP 的 popup 一一对应：线程、任务、Inbox、Routines、设置、记忆。每个按钮都执行一条 `pp` 命令：

- 任务：派工、完成、放弃。三个按钮都是把请求发给 coordinator，由它来改 TASKS.md。
- Routines：开启或关闭。
- 设置：点一行展开，点选项就保存。可选项来自 Paseo：已安装的 provider 及其模型、thinking、mode，以及 Paseo 认识的仓库。只有名字、goal、描述要打字。项目设置（`pp set`）直接生效。安全设置、profile 和新项目的默认 profile 只能由人改：保存后弹出 macOS 对话框，上面写着完整命令，点 Allow 才执行，取消或 100 秒没点就拒绝。
- 记忆：只读，要改跟 coordinator 说。

`pp board tasks|routines|settings|memory` 输出看板读取的 JSON。

## 仅限用户

以下命令要求在终端里由人执行，agent 调用会被拒绝：

- `pp safety set|yolo`、`pp profile add|edit|remove|allow|default`；
- `pp routine approve`；
- 编辑 `config.json` 和 `approved-routines.json`。

这些命令设了 `PP_ASK=dialog`（看板就是这样调用的）时，在 macOS 上会弹对话框问你，而不是直接拒绝。agent 自己设这个变量，也只是弹出一个要你确认的对话框。

## 测试

```sh
npm test      # 纯逻辑：TOML、TASKS.md、分组、brief、inbox、PR、routine
```

旧原型（`step0/`、`.trash/`）没有放进仓库。

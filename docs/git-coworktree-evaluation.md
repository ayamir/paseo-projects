# git-coworktree 能替换 PP 默认的 Git worktree 吗？

**不能直接替换。** `git-coworktree` 可以只优化**创建**，结果仍是 Git 原生登记的 linked worktree，PP 可以识别它并用原生 Git 回收。但它还会在创建时从源目录导入 `.worktreeinclude` 选中的忽略文件；本机实测，PP 的创建身份校验通过后，模拟 `.env` 仍然在新目录中。保留原生 `git worktree` 为默认。

评估日期：2026-11-30。以 [`dwisiswant0/git-coworktree` 首个发行版 v0.1.0][release] 为准，提交 [`0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771`][rev]。同时核对了 `base` 的一个快照 [`d5395ce6b1b3db63b1cea8b045b227c32453fa2a`][head]；[与发行版相比][compare]只改了 README 和 CI。PP 以当时本地工作区为准（HEAD `f0a98d260ad63856590fd6d719872bd8f358bf6d`，含未提交改动）。本评估不同于 [gabrielkoerich/git-cow 的评估](git-cow-evaluation.md)。

## 创建：少写一遍，但不一定更快

- **不是替换 Git 命令。** `git coworktree add` 是 PATH 上的 `git-coworktree` 外部子命令，当前 PP 的 `git worktree add` 不会自动经过它。[上游用法][usage]。它先让 Git 用 `worktree add --no-checkout` 注册路径、分支和锁，再从调用所在的源工作副本挑选与目标提交匹配的 tracked 普通文件做 CoW 克隆；从裸仓库调用则在已注册的可用工作副本中选来源。[注册与 checkout][add]、[来源选择][source]。
- **合格的 tracked 文件不会先完整 checkout 再复制。** 上游比较源索引和目标树的 mode/blob，排除需要 checkout 转换的文件；验证克隆内容后记录到新 worktree 的索引，由 Git `reset --hard --no-recurse-submodules` 补齐没克隆或不匹配的文件。接受的克隆共享数据块，但仍有读、哈希和元数据写入。LFS 等 filter、CRLF 转换、符号链接和 submodule 交还给 Git，sparse checkout 不做 tracked 克隆；不把源的未提交 tracked 修改当作起点。[候选与转换][select]、[索引校验与回退][index]、[上游对照测试（不同提交、脏源、锁）][parity]。
- **平台取决于执行 `add` 的主机和文件系统。** macOS/APFS 用 `fclonefileat`，满足条件时也能整目录 `clonefileat`；Linux 的 btrfs、启用 reflink 的 XFS 等用逐文件 `FICLONE`。跨文件系统、卷不支持克隆，或文件不符合条件时，未克隆的 tracked 文件由 Git 正常写出；这不等于跳过 `.worktreeinclude`。Windows、Git 低于 2.36、显式 `--no-checkout` 等会直接透传原生 `add`。[Darwin][darwin]、[Linux][linux]、[透传条件][pass]、[发行版 CI（macOS、XFS/btrfs 与不支持 reflink 的对照）][ci]。PP 的 SSH 命令在远端执行，远端非交互 PATH 要能找到二进制，源和目的必须能在远端实际 reflink；本机 APFS 不是远端验收。[PP 主机实现](../orchestrator/threads.mjs#L31-L48)

**节省磁盘不保证提速。** 上游用暖页缓存测 `add`：同提交的 Linux v6.12 仓库在 APFS 从 9.15 s / 1,655 MiB 降到 5.87 s / 38–39 MiB；Rust `HEAD~200` 则从 5.85 s 增至 7.07 s。XFS 上同提交 next.js 从 1.05 s 增至 1.24 s，新增占用从 304 MiB 降到 34 MiB。这是上游用 `df` 测出的增量，不是 PP 的启动或回收基准；不能用 `du` 直接推算共享块或可回收空间。[上游测量方法与数据][bench]

## 状态与缓存：阻止直接替换的差异

`add` 的非透传路径从**当前源目录**读取 `.worktreeinclude`，不是从 PP 固定的目标 OID 读取。命中模式且在源被 Git 忽略的 `.env`、`node_modules/` 或本机配置，可以被克隆，不能 reflink 时还会全量复制。它在 `post-checkout` 之前做，`core.hooksPath=/dev/null` 不会关闭它。上游跳过既有目标和受保护 tracked 路径，逐项完成后再就位，失败会警告并保留 worktree；这些措施不验证内容是否新鲜、是否有凭据，也不保证缓存集合整体完成。`coworktree.patchIndex=false` 只改[索引写入方式][index-config]；v0.1.0 没有保留 CoW 又关掉自动 include 的选项。[include 行为][include]、[落盘实现][include-place]、[跨文件系统仍复制的测试][include-xdev]

PP 普通创建以记录的提交为准；`--inherit-dirty` 是单独的本机显式机制，PP 固定并验证种子，用 `--no-checkout` 后再自行 reset。这条路径只是上游透传，既不加速也不导入 `.worktreeinclude`。PP 的缓存复用另走本机 `working-copy-cache.json`：按仓库声明范围，复验基线与两端的输入哈希、逐项输出哈希，排除私有路径；目标已存在或验证不明就不复用。上游的预先导入会绕过这一段，即使 PP 判为冷缓存也不会撤销已复制的文件。未知忽略文件还可能按 PP 回收规则阻塞删除。[PP 创建](../orchestrator/working-copy.mjs#L154-L198)、[种子与后端选择](../orchestrator/threads.mjs#L713-L775)、[缓存实现](../orchestrator/copy-inputs.mjs#L304-L364)、[生命周期 AC03/04/11/12/20/21](specs/working-copy-lifecycle.md#L120-L140)

## 身份、恢复与回收

PP 先记录线程、主机、固定提交和本次 nonce 对应的唯一路径，再以 `--lock --reason 'pp creation <nonce>' -b <branch> -- <path> <oid>` 创建；Paseo 只消费核验过的路径。上游保留调用方的锁，不会把它当作自己的 `initializing` 锁释放。PP 恢复时仍要核验 `.git`、共同 Git 目录、注册反链、锁、分支、OID 和 tracked diff，写 `pp-working-copy` 标记，记录路径及注册目录的身份；确认 `ready` 后才解除自己的锁。这个 diff 不会发现被导入的忽略文件，不能将“身份匹配”当作“内容来源符合策略”。[上游锁及注册][lock]、[PP 记录与恢复](../orchestrator/working-copy.mjs#L180-L262)、[PP 就绪](../orchestrator/threads.mjs#L378-L419)、[Paseo 启动](../orchestrator/threads.mjs#L780-L812)

`list/remove/repair` 等仍是原生 Git（[上游透传测试][nonadd]）；**PP 的回收检查不能省**。保留身份、占用、未知内容/独有提交、归档凭据等检查，继续用无 `--force` 的 `git worktree remove` 并验证结果；SSH 结果未知时也不能盲目重发。上游自己的失败清理不是 PP 恢复协议：例如 SIGKILL 可能留下已注册但未完成 checkout 的锁定目录，正在克隆的文件还没验证。命令结果不明时应核对原登记，不能再分配或强删。[上游失败与中断说明][interrupt]、[PP 回收实现](../orchestrator/disposal.mjs#L526-L619)、[PP 创建协调](../orchestrator/threads.mjs#L541-L576)

## 本机验证与建议

本机验证用 v0.1.0 源码构建，未安装；运行环境为隔离的合成仓库、macOS 27.2.1 arm64 / APFS / Git 2.56.1。用 PP 的参数形式从更新且有未提交修改的源 checkout 较老的固定 OID，对照原生 `add`。两者锁理由、分支、OID、共同 Git 目录、反链、HEAD reflog 动作及 CRLF 文件字节一致；未带入普通未跟踪文件或脏 tracked 内容，禁用的 hook 未执行，`git fsck --full --strict` 通过。一个 4 MiB tracked 文件用 `F_LOG2PHYS_EXT` 检查到首块共享而 inode 不同（原生对照不共享）；写新副本后该块不再共享，源不变。这不是整个目录的磁盘或速度基准。

加入 `.worktreeinclude` 后，只有 wrapper 自动带入了虚构的 ignored `.env`。用当前 PP 的 `recover`、`verify`、`unlockCreation` 直接检查这份合成副本，标记写入、验证和解锁均成功，`.env` 仍在。`--no-checkout` 透传保留登记及锁，不 checkout、不导入；普通合成副本也可用原生 Git 解锁和移除。未跑完整 PP CLI、ticker 或 Paseo 流程；SSH 主机未连通，未做远端验收。

**继续用 PP 默认原生 `git worktree`。** 如果目标只是减轻本机大型仓库重复 checkout 的写放大，可在一次性、没有 `.worktreeinclude` 的合成仓库试验，不改现有线程。若要接入 PP，先让固定版本能可靠关闭自动 include，再只把它作为本机显式选择的 `add` 实现，保持 `git-worktree` 身份和原生回收不变；在分配前做能力选择，出错后只恢复原资源。待同任务对照测出实际物理占用和准备耗时、且中断恢复与回收验收都通过，再考虑扩大支持；SSH 不随本机试验一并开启。[PP 验收 AC23–25、AC28 与默认切换门槛](specs/working-copy-lifecycle.md#L142-L155)

[release]: https://github.com/dwisiswant0/git-coworktree/releases/tag/v0.1.0
[rev]: https://github.com/dwisiswant0/git-coworktree/commit/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771
[head]: https://github.com/dwisiswant0/git-coworktree/commit/d5395ce6b1b3db63b1cea8b045b227c32453fa2a
[compare]: https://github.com/dwisiswant0/git-coworktree/compare/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771...d5395ce6b1b3db63b1cea8b045b227c32453fa2a
[usage]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L1-L27
[add]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/add.go#L598-L660
[source]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/source.go#L19-L69
[select]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L89-L109
[index]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/seed_index.go#L68-L175
[index-config]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L117-L123
[parity]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/parity_test.go#L29-L91
[darwin]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/internal/reflink/reflink_darwin.go#L11-L64
[linux]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/internal/reflink/reflink_linux.go#L16-L75
[pass]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L93-L109
[ci]: https://github.com/dwisiswant0/git-coworktree/actions/runs/46324371944
[bench]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L125-L151
[include]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L29-L48
[include-place]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/include.go#L322-L435
[include-xdev]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/include_test.go#L968-L987
[lock]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/add.go#L387-L446
[nonadd]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/passthrough_test.go#L7-L31
[interrupt]: https://github.com/dwisiswant0/git-coworktree/blob/0e6c0234ad7cb14b69d1f35e4ed1c0a6a2a0b771/README.md#L153-L165

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const { WebSocketServer } = createRequire(fileURLToPath(import.meta.resolve("@getpaseo/client")))("ws");
const ppPath = fileURLToPath(new URL("../../bin/pp.mjs", import.meta.url));
const exec = promisify(execFile);

test("imported sessions keep their Agent and obtain a single thread number", { timeout: 30_000 }, async (context) => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), "pp-attach-"));
  const cwd = join(dir, "existing session");
  const root = join(dir, "projects");
  mkdirSync(cwd);
  const daemon = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  context.after(async () => {
    for (const socket of daemon.clients) socket.terminate();
    await new Promise((resolve) => daemon.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  await once(daemon, "listening");
  const env = { ...process.env, PASEO_URL: `ws://127.0.0.1:${daemon.address().port}/ws`, PP_CONFIG: "/dev/null" };
  const pp = async (...args) => (await exec(process.execPath, [ppPath, "--root", root, ...args], { env, timeout: 10_000 })).stdout;
  const time = new Date().toISOString();
  const agents = new Map(["codex", "claude"].map((provider) => [`${provider}-agent`, {
    id: `${provider}-agent`, workspaceId: "existing-workspace", cwd, provider, model: `${provider}-model`, title: `Existing ${provider}`,
    createdAt: time, updatedAt: time, lastUserMessageAt: time, status: "running", currentModeId: null, availableModes: [], pendingPermissions: [],
    capabilities: { supportsStreaming: true, supportsSessionPersistence: true, supportsDynamicModes: false, supportsMcpServers: false, supportsReasoningStream: false, supportsToolInvocations: false },
    labels: { existing: "keep" }, persistence: { provider, sessionId: `${provider}-session` },
  }]));
  const mutations = [];
  const claimStarted = Promise.withResolvers();
  const finishClaim = Promise.withResolvers();
  daemon.on("connection", (socket) => socket.on("message", async (raw) => {
    const packet = JSON.parse(String(raw));
    const request = packet.message ?? {};
    const send = (type, payload) => socket.send(JSON.stringify({
      type: "session", message: { type, payload: { requestId: request.requestId, ...payload } },
    }));
    if (packet.type === "hello") return send("status", { status: "server_info", serverId: "fixture" });
    if (packet.type === "ping") return socket.send(JSON.stringify({ type: "pong" }));
    const agent = agents.get(request.agentId);
    if (request.type === "fetch_agent_request") return send("fetch_agent_response", { agent: agent ?? null, error: null });
    if (request.type === "fetch_agents_request") {
      const checkout = { cwd, isGit: false, currentBranch: null, remoteUrl: null, isPaseoOwnedWorktree: false, mainRepoRoot: null };
      const entries = [...agents.values()].filter((entry) => !entry.archivedAt && entry.labels.project === request.filter.labels.project)
        .map((entry) => ({ agent: entry, project: { projectKey: "fixture", projectName: "Fixture", checkout } }));
      return send("fetch_agents_response", { entries, pageInfo: { nextCursor: null, prevCursor: null, hasMore: false } });
    }
    mutations.push(request);
    if (request.type === "update_agent_request") {
      Object.assign(agent.labels, request.labels);
      if (agent.provider === "codex") {
        claimStarted.resolve();
        await finishClaim.promise;
        return send("update_agent_response", { agentId: agent.id, accepted: false, error: "label acknowledgment lost" });
      }
      return send("update_agent_response", { agentId: agent.id, accepted: true, error: null });
    }
    if (request.type === "send_agent_message_request") return send("send_agent_message_response", { agentId: agent.id, accepted: true, error: null });
    if (request.type === "archive_agent_request") {
      agent.archivedAt = time;
      return send("agent_archived", { agentId: agent.id, archivedAt: time });
    }
    if (request.type === "import_agent_request") {
      const saved = agents.get(`${request.provider}-agent`);
      if (saved?.archivedAt && saved.persistence.sessionId === request.sessionId && saved.workspaceId === request.workspaceId && saved.cwd === request.cwd) {
        delete saved.archivedAt;
        saved.status = "idle";
        return send("status", { status: "agent_resumed", agentId: saved.id, agent: saved, timelineSize: 1 });
      }
    }
    return send("rpc_error", { requestType: request.type, error: "unexpected mutation" });
  }));

  const attach = (agentId) => pp("thread", "attach", "demo", agentId, "--json");
  await pp("new", "demo");
  await pp("new", "other");
  const lost = assert.rejects(attach("codex-agent"), /t-0001 attachment incomplete: label acknowledgment lost/);
  try {
    await Promise.race([claimStarted.promise, lost.then(() => assert.fail("did not attempt to label the Agent"))]);
    await assert.rejects(pp("thread", "attach", "other", "codex-agent"), /lifecycle is busy/);
  } finally { finishClaim.resolve(); }
  await lost;
  await assert.rejects(pp("thread", "prompt", "demo", "t-0001", "--text", "Wait"), /attachment is incomplete/);
  const codex = JSON.parse(await attach("codex-agent"));
  assert.equal(JSON.parse(await attach("codex-agent")).id, codex.id);
  await assert.rejects(pp("thread", "attach", "other", "codex-agent"), /belongs to demo\/t-0001/);
  const claude = JSON.parse(await attach("claude-agent"));
  assert.deepEqual([codex.id, claude.id], ["t-0001", "t-0002"]);
  assert.deepEqual(readdirSync(join(root, "demo", "threads")).sort(), ["t-0001.json", "t-0001.task.md", "t-0002.json", "t-0002.task.md"]);
  for (const thread of [codex, claude]) {
    assert.equal(thread.agent_id, `${thread.session.provider}-agent`);
    assert.equal(thread.session.id, `${thread.session.provider}-session`);
    assert.equal(thread.cwd, cwd);
    assert.equal(thread.workspace_id, "existing-workspace");
    assert.equal(thread.working_copy, undefined);
    assert.equal(agents.get(thread.agent_id).labels.existing, "keep");
  }
  assert.deepEqual(mutations.map(({ type }) => type), ["update_agent_request", "update_agent_request"]);
  assert.match(await pp("context", "demo", "--peek"), /t-0001 \[Working\][\s\S]*t-0002 \[Working\]/);
  await pp("thread", "prompt", "demo", codex.id, "--text", "Continue this work");
  const prompt = mutations.at(-1);
  assert.equal(prompt.agentId, codex.agent_id);
  assert.equal(prompt.activeTurnBehavior, "steer");
  assert.match(prompt.text, /\.paseo-project\/demo-t-0001\/brief\.md[\s\S]*Continue this work/);
  await pp("thread", "prompt", "demo", codex.id, "--text", "One more change");
  assert.equal(mutations.at(-1).text, "One more change");
  agents.get(codex.agent_id).archivedAt = time;
  assert.match(await pp("thread", "restart", "demo", codex.id), /picking up session codex-session/);
  assert.equal(mutations.at(-2).type, "import_agent_request");
  assert.equal(mutations.at(-1).agentId, codex.agent_id);

  const original = join(cwd, "original.txt");
  writeFileSync(original, "existing work");
  writeFileSync(join(codex.thread_dir, "report.md"), "## Report\nFinished\n");
  writeFileSync(join(codex.thread_dir, "library", "output.txt"), "deliverable");
  writeFileSync(join(codex.thread_dir, "cleanup.json"), JSON.stringify({ discard: [{ path: original }] }));
  assert.match(await pp("thread", "resolve", "demo", codex.id), /agent archived/);
  assert.equal(mutations.at(-1).type, "archive_agent_request");
  assert.equal(readFileSync(original, "utf8"), "existing work");
  assert.equal(readFileSync(join(root, "demo", "threads", "t-0001.md"), "utf8"), "## Report\nFinished\n");
  assert.equal(readFileSync(join(root, "demo", "library", codex.id, "output.txt"), "utf8"), "deliverable");
});

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { localCheck, isAbusive } from "../moderation.mjs";

const dir = mkdtempSync(path.join(tmpdir(), "kb-"));
const PORT = 4555;
const base = `http://localhost:${PORT}`;
let server;

before(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
    cwd: dir, // temp folder: no .env and a throwaway database
    env: { PATH: process.env.PATH, PORT: String(PORT), DB_PATH: path.join(dir, "t.sqlite") },
    stdio: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
});

after(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

async function fan(name) {
  const r = await fetch(`${base}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email: `${name}@test.dev`, password: "password123" }),
  });
  const { token } = await r.json();
  return (text, match = "demo") =>
    fetch(`${base}/api/matches/${match}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text }),
    });
}

test("messages arrive in realtime", async () => {
  const post = await fan("asha");
  const ws = new WebSocket(`ws://localhost:${PORT}/ws?matchId=demo&channel=chat`);
  await new Promise((r) => ws.on("open", r));
  const next = new Promise((r) => ws.once("message", (d) => r(JSON.parse(d))));
  assert.equal((await post("What a six!")).status, 201);
  assert.equal((await next).message.text, "What a six!");
  ws.close();
});

test("abuse gets 422 and is not stored", async () => {
  const post = await fan("ravi");
  assert.equal((await post("you b@stard")).status, 422);
  const { messages } = await (await fetch(`${base}/api/matches/demo/chat`)).json();
  assert.ok(!messages.some((m) => m.name === "ravi"));
});

test("sixth message within 10 seconds gets 429, even when sent in parallel", async () => {
  const post = await fan("meena");
  const codes = (await Promise.all([1, 2, 3, 4, 5, 6].map((n) => post(`go ${n}`)))).map((r) => r.status);
  assert.equal(codes.filter((c) => c === 201).length, 5);
  assert.equal(codes.filter((c) => c === 429).length, 1);
});

test("unknown match gets 404", async () => {
  const post = await fan("john");
  assert.equal((await post("hello", "nope")).status, 404);
});

test("local filter", () => {
  for (const bad of ["kys", "K!LL Y0URSELF", "fuuuck you", "chutiya"]) assert.ok(localCheck(bad), bad);
  for (const ok of ["Bumrah killed it", "Skys the limit", "Niger are playing", "go India, die-hard fan"])
    assert.ok(!localCheck(ok), ok);
});

test("AI verdict blocks, and an AI outage falls back to the local filter", async (t) => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  const reply = (abusive) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ abusive }) }] } }] });

  t.mock.method(globalThis, "fetch", async () => Response.json(reply(true)));
  assert.equal(await isAbusive("subtle insult"), true);

  globalThis.fetch.mock.mockImplementation(async () => new Response("", { status: 500 }));
  t.mock.method(console, "warn", () => {});
  assert.equal(await isAbusive("nice shot"), false);
});
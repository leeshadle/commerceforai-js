// Runs against dist (build first), as the published server does.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { keyProblem } from "../dist/index.js";

const REAL_LOOKING = "cfa_test_abcdefghijklmnopqrstuvwxyz012345";

async function getStore(env) {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))], env: { PATH: process.env.PATH, ...env }, stderr: "ignore",
  }));
  try { return await client.callTool({ name: "get_store", arguments: {} }); } finally { await client.close(); }
}

test("placeholder keys are recognised, real ones are not", () => {
  for (const k of [undefined, "", "  ", "cfa_...", "cfa_test_...", "cfa_test_xxx", "your-key-here", "sk_test_abcdefghijklmnopqrstuvwxyz"]) assert.ok(keyProblem(k), String(k));
  assert.equal(keyProblem(REAL_LOOKING), null);
  assert.equal(keyProblem(REAL_LOOKING.replace("test", "live")), null);
});

test("no key and a placeholder key both explain how to get one", async () => {
  for (const env of [{}, { COMMERCEFORAI_API_KEY: "cfa_..." }]) {
    const r = await getStore(env);
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /npx commerceforai init/);
  }
});

test("a key the API refuses gets the same help", async () => {
  const api = createServer((_, res) => {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { type: "authentication_error", message: "Invalid API key" } }));
  });
  await new Promise((done) => api.listen(0, "127.0.0.1", done));
  try {
    const r = await getStore({ COMMERCEFORAI_API_KEY: REAL_LOOKING, COMMERCEFORAI_BASE_URL: `http://127.0.0.1:${api.address().port}` });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /Invalid API key\. The key was refused/);
    assert.match(r.content[0].text, /npx commerceforai init/);
  } finally { api.close(); }
});

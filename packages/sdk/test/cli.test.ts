/** Runs the built CLI (dist; build first) against a stand-in API. */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const version: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const KEY = "cfa_test_abcdefghijklmnopqrstuvwxyz012345";
const DASH = "https://dash.example/dashboard/stores/store_1";

let server: Server, base: string, dir: string;
/** "METHOD /path" → body, or a status number. */
let routes: Record<string, unknown>;
let agents: (string | undefined)[];
let bodies: unknown[];

const goLive = (extra: object = {}) => ({
  status: "not_live", taking_payments: false, live_store_id: null, test_key_maybe_in_use: false, dashboard_url: DASH,
  steps: [{ key: "live_store", status: "todo", title: "Create your live store", message: "Press Go live.", fix_url: `${DASH}/go-live` }],
  next_step: { key: "live_store", status: "todo", title: "Create your live store", message: "Press Go live.", fix_url: `${DASH}/go-live` }, ...extra,
});
const order = { order: { number: 1001, id: "ord_1", status: "paid", total: 2500, currency: "usd", items: [] }, events: [], webhooks: [], notes: [] };

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "cfa-cli-"));
  agents = [];
  bodies = [];
  routes = {
    "POST /sandbox/stores": { store_id: "store_1", name: "Shop", mode: "test", api_key: KEY, claim_url: "https://dash.example/claim" },
    "GET /v1/store": { id: "store_1", name: "Shop", mode: "test", live_store_id: null },
    "GET /v1/products": { data: [{ id: "p", active: true, variants: [{ id: "v", inventory: { available: 5 } }] }] },
    "GET /v1/setup_status": { items: [{ key: "go_live", status: "todo", message: "Real orders need a live store.", fix: `Open ${DASH}` }] },
    "GET /v1/store/go_live": goLive({ claimed: false }),
    "POST /v1/simulate/order": order,
    "POST /v1/go_live_links": { url: "https://dash.example/go-live?token=t", tell_owner: "Open this link and sign in." },
  };
  server = createServer((req, res) => {
    agents.push(req.headers["user-agent"]);
    let sent = "";
    req.on("data", (d) => (sent += d)).on("end", () => { if (sent) bodies.push(JSON.parse(sent)); });
    const body = routes[`${req.method} ${req.url!.split("?")[0]}`] ?? 404;
    res.writeHead(typeof body === "number" ? body : 200, { "content-type": "application/json" });
    res.end(JSON.stringify(typeof body === "number" ? { error: { type: "not_found", message: "Unknown path" } } : body));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const run = (args: string[], key: string | null = KEY, cwd = dir) =>
  new Promise<{ code: number; out: string }>((done) => {
    const env: NodeJS.ProcessEnv = { ...process.env, COMMERCEFORAI_BASE_URL: base };
    delete env.COMMERCEFORAI_API_KEY;
    if (key) env.COMMERCEFORAI_API_KEY = key;
    execFile(process.execPath, [cli, ...args], { cwd, env }, (e, stdout, stderr) => done({ code: e ? Number(e.code) : 0, out: stdout + stderr }));
  });

describe("init", () => {
  it("ends by telling the user it's a test store that isn't theirs yet", async () => {
    const { code, out } = await run(["init"], null);
    expect(code).toBe(0);
    expect(out).toMatch(/Tell the user:\n {2}This is a test store[\s\S]+commerceforai go-live[\s\S]+commerceforai claim`\.\s*$/);
    expect(agents).toEqual([`commerceforai-cli/${version}`]);
  });
  it("--json has the same as one tell_user string", async () => {
    const j = JSON.parse((await run(["init", "--json"], null)).out);
    expect(j.tell_user).toMatch(/^This is a test store\..*npx commerceforai go-live/);
  });
  it("--save-to creates a missing file and folder, and the printed commands and later commands use it", async () => {
    const { code, out } = await run(["init", "--save-to", "keys/shop.env"], null);
    expect(code).toBe(0);
    expect(readFileSync(join(dir, "keys/shop.env"), "utf8")).toBe(`COMMERCEFORAI_API_KEY=${KEY}\n`);
    expect(out).toContain("npx commerceforai go-live --save-to keys/shop.env");
    expect((await run(["status", "--save-to", "keys/shop.env"], null)).code).toBe(0);
  });
  it("--json leaves the API key out when it's saved to a file, and has it when it isn't or when asked", async () => {
    const first = await run(["init", "--json"], null);
    expect(first.out).not.toContain(KEY);
    expect(JSON.parse(first.out)).toMatchObject({ ok: true, env_var: "COMMERCEFORAI_API_KEY", env_file: expect.stringMatching(/\.env\.local$/) });
    expect(readFileSync(join(dir, ".env.local"), "utf8")).toContain(KEY);
    expect(JSON.parse((await run(["init", "--json", "--no-write"], null)).out).api_key).toBe(KEY);
    expect(JSON.parse((await run(["init", "--json", "--force", "--print"], null)).out).api_key).toBe(KEY);
  });
  it("adds the key file to .gitignore when nothing covers it, once, and leaves it alone when something does", async () => {
    writeFileSync(join(dir, ".gitignore"), ".env\n.env.production");
    expect((await run(["init"], null)).out).toContain("(added to .gitignore)");
    const after = readFileSync(join(dir, ".gitignore"), "utf8");
    expect(after).toMatch(/^\.env\n\.env\.production\n[\s\S]*\n\/\.env\.local\n$/);
    expect(JSON.parse((await run(["init", "--force", "--json"], null)).out).gitignore).toBe("ok");
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe(after);
  });
  it("warns when git already tracks the key file", async () => {
    writeFileSync(join(dir, ".env.local"), "A=1\n");
    for (const args of [["init", "-q"], ["add", "-f", ".env.local"]]) execFileSync("git", args, { cwd: dir });
    const j = JSON.parse((await run(["init", "--json"], null)).out);
    expect(j).toMatchObject({ gitignore: "not_ignored", warnings: [expect.stringContaining("git rm --cached")] });
  });
  it("names the store from the project and says how to change it", async () => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "third-bell" }));
    const { out } = await run(["init"], null);
    expect(bodies.at(-1)).toEqual({ name: "Third Bell" });
    expect(out).toContain("commerce.store.update({ name:");
  });
  it("--template astro sits inside the site's layout; without one it brings a page and says which line to change", async () => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { astro: "7", "@astrojs/node": "1" } }));
    let j = JSON.parse((await run(["init", "--template", "astro", "--json"], null)).out);
    expect(j.template).toMatchObject({ layout: null, created: expect.arrayContaining(["src/layouts/ShopDocument.astro"]) });
    expect(j.template.next_steps.join()).toContain("src/layouts/Shop.astro");
    rmSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "src/layouts"), { recursive: true });
    writeFileSync(join(dir, "src/layouts/Layout.astro"), "<html><body><slot /></body></html>");
    j = JSON.parse((await run(["init", "--template", "astro", "--json"], null)).out);
    expect(j.template.layout).toBe("src/layouts/Layout.astro");
    expect(j.template.created).not.toContain("src/layouts/ShopDocument.astro");
    expect(readFileSync(join(dir, "src/layouts/Shop.astro"), "utf8")).toContain('from "./Layout.astro"');
  });
  it("--template on an existing key asks the API, and says nothing once the store takes payments", async () => {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { next: "16" } }));
    writeFileSync(join(dir, ".env.local"), `COMMERCEFORAI_API_KEY=${KEY}\n`);
    expect((await run(["init", "--template", "nextjs"], null)).out).toContain("Tell the user:");
    routes["GET /v1/store/go_live"] = goLive({ status: "live", taking_payments: true, claimed: true });
    expect((await run(["init", "--template", "nextjs"], null)).out).not.toContain("Tell the user:");
  });
});

describe("test-order", () => {
  it("prefers the API's tell_user", async () => {
    routes["POST /v1/simulate/order"] = { ...order, tell_user: "From the API." };
    expect((await run(["test-order"])).out).toMatch(/Tell the user:\n {2}From the API\.\s*$/);
    expect(JSON.parse((await run(["test-order", "--json"])).out).tell_user).toBe("From the API.");
  });
  it("works it out when the API doesn't say", async () => {
    expect((await run(["test-order"])).out).toContain("It isn't in your account yet");
  });
  it("says nothing once live, and still succeeds on an API without go-live progress", async () => {
    routes["GET /v1/store/go_live"] = goLive({ status: "live", taking_payments: true, claimed: true });
    expect((await run(["test-order"])).out).not.toContain("Tell the user:");
    routes["GET /v1/store/go_live"] = 404;
    const r = await run(["test-order"]);
    expect(r).toMatchObject({ code: 0 });
    expect(r.out).not.toContain("Tell the user:");
  });
});

describe("status and go-live", () => {
  it("never prints a dashboard URL for a store that isn't live, claimed: false or unknown", async () => {
    for (const extra of [{ claimed: false }, {}]) {
      routes["GET /v1/store/go_live"] = goLive(extra);
      const { out } = await run(["status"]);
      expect(out).toContain("Next: run `npx commerceforai go-live`");
      expect(out).not.toContain("dash.example");
    }
  });
  it("prints the Test key warning when the API reports it", async () => {
    expect((await run(["status"])).out).not.toContain("Checkouts are still being made");
    routes["GET /v1/store"] = { id: "store_1", name: "Shop", mode: "test", live_store_id: "store_2" };
    routes["GET /v1/store/go_live"] = goLive({ status: "setup_needed", live_store_id: "store_2", claimed: true, test_key_maybe_in_use: true });
    const { out } = await run(["status"]);
    expect(out).toContain("! Checkouts are still being made with the Test key");
    expect(out).toContain(`Next: ${DASH}/go-live`);
  });
  it("explains a 404 from an older API instead of failing", async () => {
    routes["GET /v1/store/go_live"] = 404;
    const { code, out } = await run(["status"]);
    expect(code).toBe(0);
    expect(out).toMatch(/older version that doesn't report go-live progress \(HTTP 404/);
  });
  it("go-live prints the API's tell_owner", async () => {
    expect((await run(["go-live", "--print"])).out).toContain("Tell the store owner:\n  Open this link and sign in.");
    expect(JSON.parse((await run(["go-live", "--print", "--json"])).out).tell_owner).toBe("Open this link and sign in.");
  });
});

describe("themes", () => {
  const themes = fileURLToPath(new URL("../templates/themes/", import.meta.url));
  const names = readdirSync(themes);

  it("a new store asks for this CLI's version or newer, with a lockfile that agrees", async () => {
    for (const theme of names) {
      const { code, out } = await run(["init", "--theme", theme, "--dir", `my-${theme}`], null);
      expect(code, out).toBe(0);
      const app = join(dir, `my-${theme}`);
      expect(JSON.parse(readFileSync(join(app, "package.json"), "utf8"))).toMatchObject({ name: `my-${theme}`, dependencies: { commerceforai: `^${version}` } });
      const lock = JSON.parse(readFileSync(join(app, "package-lock.json"), "utf8"));
      expect(lock.packages[""].dependencies.commerceforai).toBe(`^${version}`);
      expect(lock.packages["node_modules/commerceforai"]).toBeUndefined();
      expect(existsSync(join(app, ".env.local"))).toBe(true);
    }
  });
  it("the theme in this repo can't pin an old commerceforai, for people who copy the folder", () => {
    const [major, minor, patch] = version.split(".").map(Number) as [number, number, number];
    for (const theme of names) {
      const range = JSON.parse(readFileSync(join(themes, theme, "package.json"), "utf8")).dependencies.commerceforai as string;
      const m = range.match(/^\^(\d+)\.(\d+)\.(\d+)$/);
      expect(m, `${theme}: use a caret range, not ${range}`).toBeTruthy();
      expect([Number(m![1]), Number(m![2])], `${theme}: ${range} doesn't include ${version}`).toEqual([major, minor]);
      expect(Number(m![3])).toBeLessThanOrEqual(patch);
      const lock = JSON.parse(readFileSync(join(themes, theme, "package-lock.json"), "utf8"));
      expect(lock.packages[""].dependencies.commerceforai).toBe(range);
      expect(lock.packages["node_modules/commerceforai"], `${theme}: remove the pinned commerceforai entry`).toBeUndefined();
    }
  });
});

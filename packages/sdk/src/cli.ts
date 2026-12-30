#!/usr/bin/env node
/**
 * npx commerceforai init
 *
 * Creates a free test-mode store and API key with no sign-up, saves the key to .env.local,
 * and prints a link a person uses later to claim the store and connect Stripe.
 * Designed for coding agents: `--json` prints machine-readable output.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { keyFile, NEW_STORE, oneLine, shouldWait, tellUser, tellUserBlock, withKeyFile, type OwnerState } from "./cli-options.js";
import { gitignoreCovers, pickAstroLayout, storeName, useAstroLayout } from "./project.js";
import { themeLock, themePackage } from "./theme-package.js";

const VERSION: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const USER_AGENT = `commerceforai-cli/${VERSION}`;

const HELP = `Usage: npx commerceforai <command> [options]

Commands:
  init       Create a free test-mode store and API key (no sign-up needed)
  claim      Open the page that makes you this test store's owner, in your browser
  go-live    Copy this test store to a live store; the owner signs in and connects Stripe
  status     Which store and mode this API key is for, and what's left before real orders
  export     Save all of this store's data (products, orders, customers, returns,
             discounts, subscriptions, gift cards...) as JSON files in a folder
  test-order Prove a purchase works, no browser: runs a real test-mode order
             (stock, order, events, webhooks) and prints what happened

claim, go-live, status, test-order and export use COMMERCEFORAI_API_KEY (from the environment, .env.local or .env).
If init saved the key in another file, pass them the same --save-to <path>.
claim and go-live links log someone in, so they open in the browser instead of being printed;
add --print to show the link (e.g. over SSH), and treat it like a password.

Options for go-live:
  --wait               Wait up to 20 minutes and print each step as the owner finishes it
                       (Ctrl-C stops waiting; the link keeps working). This is the default
                       only in an interactive terminal without --json; agents and scripts get
                       the result right away and check progress with \`status\` instead.
  --no-wait            Never wait, even in a terminal.
  --json               Print { ok, opened, tell_owner, status, next_steps }
                       (status: GET /v1/store/go_live)

Options for init:
  --template nextjs    Also add a working storefront to this Next.js app (App Router):
                       /shop product grid, product pages, cart, Stripe checkout,
                       thank-you page and order lookup. It sits inside your own layout
                       and uses your font and colours. Never overwrites files.
  --template astro     The same storefront for an Astro project (server-rendered
                       pages under src/pages/shop; needs a server adapter).
                       Reuses COMMERCEFORAI_API_KEY if it's already set.
  --theme <name>       Start a new store from a complete theme (Next.js + Tailwind:
                       home, collection, product, cart, Stripe checkout) in an empty
                       folder, then create the test store for it. Themes:
                       https://commerceforai.com/themes (e.g. --theme utility)
  --dir <path>         With --theme: the folder to create (default: this folder,
                       which must be empty)
  --name <name>        Store name (default: from package.json or the folder name)
  --save-to <path>     File to save COMMERCEFORAI_API_KEY in (default: .env.local).
                       (--env-file does the same, but Node 20+ can take that flag for
                       itself and stop if the file doesn't exist yet.)
  --no-write           Don't write any file; just print the key
  --force              Replace an existing COMMERCEFORAI_API_KEY in the env file
  --json               Print JSON (for agents and scripts). The API key is left out, because
                       it's in the file; with --no-write or --print it's included
  --base-url <url>     API base URL (default: https://api.commerceforai.com)
  -h, --help           Show this help

Options for test-order (test stores only; never charges a card or emails anyone):
  --variant <id>       Variant to buy, repeatable as --variant a,b (default: the first
                       in-stock variant of each of up to 3 products)
  --quantity <n>       Quantity of each (default 1)
  --fulfill            Also mark the order shipped
  --json               Print the full simulated order as JSON
`;

function parse(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "--no-write" || a === "--no-wait" || a === "--wait" || a === "--force" || a === "--json" || a === "--print" || a === "--fulfill") o[a.slice(2)] = true;
    else if (a.startsWith("--")) {
      const [k, inline] = a.slice(2).split("=", 2) as [string, string | undefined];
      o[k] = inline ?? argv[++i] ?? "";
    } else pos.push(a);
  }
  return { o, pos };
}

function defaultName() {
  let packageName: unknown;
  try { packageName = JSON.parse(readFileSync(resolve("package.json"), "utf8")).name; } catch {}
  return storeName(packageName, process.cwd(), homedir());
}

/**
 * Makes sure git ignores the file with the API key (Astro's own .gitignore doesn't cover .env.local), by adding a line
 * to this folder's .gitignore if needed. warning: what we couldn't fix ourselves.
 */
function keepOutOfGit(envFile: string): { gitignore: "ok" | "added" | "not_ignored"; warning?: string } {
  const git = (...args: string[]) => {
    try { execFileSync("git", args, { cwd: dirname(envFile), stdio: "ignore", timeout: 10_000 }); return 0; }
    catch (e) { return (e as { status?: number | null }).status ?? -1; }
  };
  if (git("ls-files", "--error-unmatch", envFile) === 0)
    return { gitignore: "not_ignored", warning: `git already tracks ${envFile}, so the API key would be committed. Run \`git rm --cached ${envFile}\` and add the file to .gitignore.` };
  const here = relative(process.cwd(), envFile).split("\\").join("/");
  let text = "";
  try { text = readFileSync(resolve(".gitignore"), "utf8"); } catch {}
  // git knows every ignore file. Outside a repository, or without git, read this folder's .gitignore ourselves.
  const known = git("check-ignore", "-q", "--no-index", envFile);
  if (known === 0 || (known !== 1 && gitignoreCovers(text, here))) return { gitignore: "ok" };
  if (here.startsWith("..") || isAbsolute(here)) return { gitignore: "not_ignored", warning: `Keep ${envFile} out of git: it holds the API key.` };
  try { writeFileSync(resolve(".gitignore"), `${text}${text && !text.endsWith("\n") ? "\n" : ""}${text ? "\n" : ""}# CommerceForAI API key\n/${here}\n`); }
  catch { return { gitignore: "not_ignored", warning: `Add ${here} to .gitignore so the API key isn't committed.` }; }
  return { gitignore: "added" };
}
const ignoreNote = (k: ReturnType<typeof keepOutOfGit>) => (k.warning ? `\n! ${k.warning}` : k.gitignore === "added" ? " (added to .gitignore)" : "");

async function init(o: Record<string, string | boolean>) {
  if (o.theme && o.template) {
    const msg = "Use --theme or --template, not both: a theme is already a complete store.";
    if (o.json) console.log(JSON.stringify({ ok: false, error: { type: "invalid_request", message: msg } })); else console.error(msg);
    process.exit(1);
  }
  // --theme: copy the theme app into an empty folder and work from there (env file, store name).
  const theme = typeof o.theme === "string" ? setupTheme(o.theme, typeof o.dir === "string" ? o.dir : ".") : null;
  if (theme && !theme.ok) {
    if (o.json) console.log(JSON.stringify({ ok: false, error: { type: "invalid_request", message: theme.error } })); else console.error(theme.error);
    process.exit(1);
  }
  const base = String(o["base-url"] ?? process.env.COMMERCEFORAI_BASE_URL ?? "https://api.commerceforai.com").replace(/\/$/, "");
  const saveTo = keyFile(o);
  const envFile = resolve(saveTo ?? ".env.local");
  const write = !o["no-write"];
  // Commands we print must find the key where we saved it.
  const cmd = (text: string) => (write ? withKeyFile(text, saveTo) : text);

  const template = typeof o.template === "string" ? o.template : null;
  if (template && template !== "nextjs" && template !== "astro") {
    const msg = `Unknown template "${template}". Available: nextjs, astro`;
    if (o.json) console.log(JSON.stringify({ ok: false, error: { type: "invalid_request", message: msg } })); else console.error(msg);
    process.exit(1);
  }
  const hasKey = existsSync(envFile) && /^COMMERCEFORAI_API_KEY=/m.test(readFileSync(envFile, "utf8"));
  // With a template and an existing key: just add the storefront.
  if (template && hasKey && !o.force) {
    const sc = scaffold(template as Template);
    const kept = keepOutOfGit(envFile);
    // An existing key can be for any store, so ask what's still true of it (left out if the API can't say).
    const key = readKey(envFile);
    const tell = sc.ok && key?.startsWith("cfa_test_") ? tellUser((await goLiveStatus(base, key)).data) : null;
    if (o.json) console.log(JSON.stringify({ ok: sc.ok, store_created: false, env_file: envFile, gitignore: kept.gitignore, ...(kept.warning ? { warnings: [kept.warning] } : {}), template: sc, ...(tell ? { tell_user: cmd(oneLine(tell)) } : {}) }));
    else {
      printScaffold(sc, "Using the COMMERCEFORAI_API_KEY already in " + envFile.split("/").pop() + ignoreNote(kept), cmd);
      if (tell) console.log(cmd(tellUserBlock(tell)) + "\n");
    }
    process.exit(sc.ok ? 0 : 1);
  }
  if (write && hasKey && !o.force) {
    const msg = `${envFile} already has COMMERCEFORAI_API_KEY. Re-run with --force to replace it, or --no-write to just print a new key.`;
    if (o.json) console.log(JSON.stringify({ ok: false, error: { type: "already_configured", message: msg } }));
    else console.error(msg);
    process.exit(1);
  }

  // Before creating the store, so a bad path never leaves a store whose key was lost.
  if (write) mkdirSync(dirname(envFile), { recursive: true });
  const named = typeof o.name === "string" && o.name ? { name: o.name, from: "" } : defaultName();
  const res = await fetch(`${base}/sandbox/stores`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": USER_AGENT },
    body: JSON.stringify({ name: named?.name }),
  }).catch((e) => {
    console.error(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok) {
    if (o.json) console.log(JSON.stringify({ ok: false, error: json?.error ?? { message: `HTTP ${res.status}` } }));
    else console.error(`CommerceForAI: ${json?.error?.message ?? `HTTP ${res.status}`}`);
    process.exit(1);
  }

  if (write) {
    const line = `COMMERCEFORAI_API_KEY=${json.api_key}\n`;
    if (existsSync(envFile)) {
      const cur = readFileSync(envFile, "utf8");
      if (/^COMMERCEFORAI_API_KEY=.*$/m.test(cur)) writeFileSync(envFile, cur.replace(/^COMMERCEFORAI_API_KEY=.*$/m, line.trim()));
      else appendFileSync(envFile, (cur.endsWith("\n") || cur === "" ? "" : "\n") + line);
    } else writeFileSync(envFile, line);
  }
  const kept = write ? keepOutOfGit(envFile) : null;
  const created = `Created test store "${json.name}" (${json.store_id})`;
  const saved = write ? ` and saved COMMERCEFORAI_API_KEY to ${envFile.split("/").pop()}${ignoreNote(kept!)}` : `\n  API key: ${json.api_key}`;
  const rename = `Shoppers will see the store name "${json.name}"${named?.from ? ` (from ${named.from})` : ""}. To change it: commerce.store.update({ name: "..." }), or in the dashboard.`;

  const sc = template ? scaffold(template as Template) : null;
  const tell = tellUser(NEW_STORE)!;
  if (o.json) {
    console.log(JSON.stringify({
      ok: true, store_id: json.store_id, name: json.name, mode: json.mode,
      // The key is a secret and it's in env_file: print it only when it isn't saved anywhere, or when asked to.
      ...(!write || o.print ? { api_key: json.api_key } : {}),
      // The claim link logs whoever opens it in as the owner: have the user run `npx commerceforai claim` rather than showing it.
      claim_url: json.claim_url, claim_command: cmd("npx commerceforai claim"), go_live_command: cmd("npx commerceforai go-live"),
      env_file: write ? envFile : null, env_var: "COMMERCEFORAI_API_KEY", ...(kept ? { gitignore: kept.gitignore } : {}), ...(kept?.warning ? { warnings: [kept.warning] } : {}), docs: "https://commerceforai.com/llms.txt",
      test_purchase: `${cmd("npx commerceforai test-order")} (no browser; Stripe's hosted checkout doesn't run headless)`,
      tell_user: cmd(oneLine(tell)), ...(sc ? { template: sc } : {}),
      ...(theme?.ok ? { theme: { name: theme.name, dir: theme.dir, files: theme.files, next_steps: theme.nextSteps } } : {}),
    }));
    return;
  }
  if (theme?.ok) {
    console.log(`
✓ Created a "${theme.name}" store in ${theme.shown} (${theme.files} files)
✓ ${created}${saved}
  ${rename}

Next:
  ${theme.nextSteps.join("\n  ")}
  Store name, hero and copy: lib/site.ts. The whole look: app/tokens.css.
  Add products (commerce.products.create, the MCP server, or connect Printify/Printful).
  Until then the theme shows its demo products.

Prove a purchase works (no browser): ${cmd("npx commerceforai test-order")}

${cmd(tellUserBlock(tell))}
`);
    return;
  }
  if (sc) {
    printScaffold(sc, `${created}${saved}\n  ${rename}`, cmd);
    console.log(cmd(tellUserBlock(tell)) + "\n");
    return;
  }
  console.log(`
✓ ${created}
  ${rename}
${write ? `✓ Saved COMMERCEFORAI_API_KEY to ${envFile}${ignoreNote(kept!)}` : `  API key: ${json.api_key}`}

Test mode is free forever.

Next:
  npm install commerceforai
  Add products (commerce.products.create, or connect Printify/Printful)
  Docs for you and your agent: https://commerceforai.com/llms.txt

Prove a purchase works (no browser): ${cmd("npx commerceforai test-order")}
  Stripe's hosted checkout page doesn't run in headless browsers, so don't script it;
  test-order runs the same purchase path (stock, order, events, webhooks). To pay by
  hand in your own browser, use card 4242 4242 4242 4242.

${cmd(tellUserBlock(tell))}
`);
}

// ---------- --theme <name> ----------

type ThemeSetup =
  | { ok: true; name: string; dir: string; shown: string; files: number; nextSteps: string[] }
  | { ok: false; error: string };

// Never copied into a new store: build output, installs, local links and keys.
const THEME_SKIP = new Set(["node_modules", ".next", ".vercel", "screens", ".env", ".env.local", "tsconfig.tsbuildinfo"]);
// npm strips .gitignore files from published packages, so the CLI writes one (keeps the API key out of git).
const THEME_GITIGNORE = "node_modules/\n.next/\n.vercel/\n*.tsbuildinfo\n.env*\n";

function setupTheme(name: string, dirArg: string): ThemeSetup {
  const root = fileURLToPath(new URL("../templates/themes/", import.meta.url));
  const available = existsSync(root) ? readdirSync(root).filter((d) => statSync(join(root, d)).isDirectory()) : [];
  if (!available.includes(name)) return { ok: false, error: `Unknown theme "${name}". Available: ${available.join(", ") || "none"} (see https://commerceforai.com/themes).` };
  const dir = resolve(dirArg);
  const shown = relative(process.cwd(), dir) || ".";
  if (existsSync(dir) && readdirSync(dir).some((f) => f !== ".git" && f !== ".DS_Store"))
    return { ok: false, error: `${shown === "." ? "This folder" : shown} isn't empty. Run in an empty folder, or pass --dir my-store to create one.` };
  const from = join(root, name);
  let files = 0;
  const copy = (src: string, dest: string) => {
    for (const f of readdirSync(src)) {
      if (THEME_SKIP.has(f) || f === ".gitignore") continue;
      const s = join(src, f), d = join(dest, f);
      if (statSync(s).isDirectory()) copy(s, d);
      else { mkdirSync(dirname(d), { recursive: true }); writeFileSync(d, readFileSync(s)); files++; }
    }
  };
  copy(from, dir);
  writeFileSync(join(dir, ".gitignore"), THEME_GITIGNORE);
  // package.json and the lockfile: named after the folder, on this CLI's own version or newer.
  const folder = dir.split(/[\\/]/).pop() || "store";
  for (const [file, make] of [["package.json", themePackage], ["package-lock.json", themeLock]] as const) {
    const path = join(dir, file);
    if (existsSync(path)) writeFileSync(path, make(readFileSync(path, "utf8"), folder, VERSION));
  }
  process.chdir(dir);
  const pm = existsSync(join(dir, "pnpm-lock.yaml")) ? "pnpm" : "npm";
  return { ok: true, name, dir, shown, files: files + 1, nextSteps: [...(shown === "." ? [] : [`cd ${shown}`]), `${pm} install`, `${pm} run dev   (http://localhost:3000)`] };
}

// ---------- --template nextjs ----------

type Template = "nextjs" | "astro";
type Scaffold = { ok: boolean; template: Template; base: string; created: string[]; skipped: string[]; install_command: string | null; open: string; next_steps?: string[]; /** Astro: the site layout the shop sits in, if we found one. */ layout?: string | null; error?: string };

function scaffold(template: Template): Scaffold {
  const fail = (error: string): Scaffold => ({ ok: false, template, base: "", created: [], skipped: [], install_command: null, open: "", error });
  const app = template === "astro" ? "an Astro project (e.g. after `npm create astro@latest`)" : "a Next.js app (e.g. after `npx create-next-app@latest`)";
  let pkg: any;
  try { pkg = JSON.parse(readFileSync(resolve("package.json"), "utf8")); } catch { return fail(`No package.json here. Run this in ${app}.`); }
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  if (template === "nextjs" && !deps.next) return fail("This isn't a Next.js app (no `next` dependency). Create one with `npx create-next-app@latest`, then re-run.");
  if (template === "astro" && !deps.astro) return fail("This isn't an Astro project (no `astro` dependency). Create one with `npm create astro@latest`, then re-run.");
  // Next.js: App Router lives in src/app or app. Astro: the template brings its own src/.
  const base = template === "astro" ? "" : existsSync(resolve("src/app")) ? "src" : existsSync(resolve("app")) ? "" : existsSync(resolve("src")) ? "src" : "";
  const from = fileURLToPath(new URL(`../templates/${template}/`, import.meta.url));
  const created: string[] = [], skipped: string[] = [];
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]);
  // Astro: sit inside the site's own layout when it's clear which one that is. Otherwise the shop brings a bare page.
  const layouts = resolve("src/layouts");
  const layout = template === "astro" && existsSync(layouts)
    ? pickAstroLayout(readdirSync(layouts).filter((f) => f.endsWith(".astro")).map((file) => ({ file, source: readFileSync(join(layouts, file), "utf8") }))) : null;
  for (const file of walk(from)) {
    const rel = relative(from, file).split("\\").join("/");
    if (layout && rel === "src/layouts/ShopDocument.astro") continue;
    const to = resolve(base, rel);
    const shown = relative(process.cwd(), to);
    if (existsSync(to)) { skipped.push(shown); continue; }
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, layout && rel === "src/layouts/Shop.astro" ? useAstroLayout(readFileSync(file, "utf8"), layout) : readFileSync(file));
    created.push(shown);
  }
  // Files kept from an older starter don't have the links, variables or handles, so only say how to get the new one.
  const steps = (link: string, css: string) => created.length && skipped.length
    ? ["Some shop files were already here and were kept. If they're from an older version of this starter, the new files may not work with them. For the new version, move the old ones away and run this again."]
    : [`Put <ShopLink /> and <CartLink /> (from ${link}) in your header. The shop's own small bar then hides itself.`,
    `Match your brand: set --cfa-accent and the other variables listed at the top of ${css} in your own CSS. Font, text colour and background already come from your site.`,
    "Give each product a handle, like metadata: { handle: \"trail-tee\" }, so its address (/shop/trail-tee) stays the same when you go live. Product IDs change.",
  ];
  const pm = existsSync(resolve("pnpm-lock.yaml")) ? "pnpm add" : existsSync(resolve("yarn.lock")) ? "yarn add" : existsSync(resolve("bun.lockb")) || existsSync(resolve("bun.lock")) ? "bun add" : "npm install";
  if (template === "astro") {
    // The shop renders on the server (it reads live stock and creates checkouts), so Astro needs an adapter.
    const adapter = Object.keys(deps).find((d) => /^@astrojs\/(node|vercel|netlify|cloudflare)$/.test(d));
    return { ok: true, template, base: ".", created, skipped, install_command: deps.commerceforai ? null : `${pm} commerceforai`, open: "http://localhost:4321/shop",
      layout: layout ? `src/layouts/${layout.file}` : null,
      next_steps: [
        ...(adapter ? [] : ["Add a server adapter so the shop can render on demand: `npx astro add node` (or vercel, netlify, cloudflare for your host)."]),
        // Without this, Astro's Node server takes its own address for localhost and refuses every form as cross-site (403).
        ...(!adapter || adapter === "@astrojs/node" ? ["With the Node adapter, tell Astro your domain before you go live, or adding to the cart fails with a 403. In astro.config.mjs: security: { allowedDomains: [{ hostname: \"your-domain.com\" }] }"] : []),
        ...(skipped.includes("src/layouts/Shop.astro") ? [] : [layout
          ? `The shop sits inside src/layouts/${layout.file}. If that's the wrong layout, change the import at the top of src/layouts/Shop.astro.`
          : "The shop has a bare page of its own, because it wasn't clear which layout is your site's. To put it inside your site, change one line at the top of src/layouts/Shop.astro: import Layout from \"./YourLayout.astro\";"]),
        ...steps("src/components", "src/styles/shop.css"),
      ] };
  }
  const at = base ? `${base}/app/shop` : "app/shop";
  return { ok: true, template: "nextjs", base: base || ".", created, skipped, install_command: deps.commerceforai ? null : `${pm} commerceforai`, open: "http://localhost:3000/shop",
    next_steps: steps(`${at}/links`, `${at}/shop.css`) };
}

function printScaffold(sc: Scaffold, first: string, cmd: (text: string) => string) {
  if (!sc.ok) { console.error(sc.error); return; }
  console.log(`
✓ ${first}
✓ Added the storefront: ${sc.created.length} file(s)${sc.skipped.length ? `, skipped ${sc.skipped.length} that already exist (${sc.skipped.join(", ")})` : ""}

Next:
${sc.install_command ? `  ${sc.install_command}
` : ""}${(sc.next_steps ?? []).map((x) => `  ${x}\n`).join("")}  Add a product (SDK, MCP, or connect Printify/Printful), then run your dev server and open ${sc.open}

Prove a purchase works (no browser): ${cmd("npx commerceforai test-order")}
  Stripe's hosted checkout page doesn't run in headless browsers, so don't script it;
  test-order runs the same purchase path (stock, order, events, webhooks). To pay by
  hand in your own browser, use card 4242 4242 4242 4242.
`);
}

/** The API key from the environment or this project's env files. */
function findKey(o: Record<string, string | boolean>) {
  return findKeyWithSource(o)?.key ?? null;
}

/** The API key and where it came from (the environment, or an env file's path). */
function findKeyWithSource(o: Record<string, string | boolean>): { key: string; source: string } | null {
  if (process.env.COMMERCEFORAI_API_KEY) return { key: process.env.COMMERCEFORAI_API_KEY, source: "environment (COMMERCEFORAI_API_KEY)" };
  for (const f of [keyFile(o), ".env.local", ".env"]) {
    const key = f ? readKey(resolve(f)) : null;
    if (key) return { key, source: resolve(f!) };
  }
  return null;
}

/** The key saved in one env file. */
function readKey(file: string): string | null {
  try { return readFileSync(file, "utf8").match(/^COMMERCEFORAI_API_KEY=["']?([^"'\s]+)/m)?.[1] ?? null; } catch { return null; }
}

const NO_KEY = "No COMMERCEFORAI_API_KEY found in the environment, .env.local or .env. Run `npx commerceforai init` first, or pass --save-to <path> if the key is in another file.";

/** Never print a whole key: the prefix (cfa_test_ / cfa_live_) is enough to tell which store it's for. */
const maskKey = (key: string) => `${key.slice(0, 9)}…`;

/** Opens a URL in the default browser. Resolves false when there's no browser to open (SSH, CI, containers). */
async function openBrowser(url: string): Promise<boolean> {
  const { spawn } = await import("node:child_process");
  if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false;
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url.replace(/&/g, "^&")]] : ["xdg-open", [url]];
  return new Promise((done) => {
    const child = spawn(cmd as string, args as string[], { stdio: "ignore", detached: true });
    // The launcher normally exits at once; if it lingers, assume the browser opened and let it run.
    const timer = setTimeout(() => { child.unref(); done(true); }, 3000);
    child.on("error", () => { clearTimeout(timer); done(false); });
    child.on("exit", (code) => { clearTimeout(timer); done(code === 0); });
  });
}

async function openOwnerLink(which: "claim" | "go-live", o: Record<string, string | boolean>) {
  const base = String(o["base-url"] ?? process.env.COMMERCEFORAI_BASE_URL ?? "https://api.commerceforai.com").replace(/\/$/, "");
  const fail = (message: string) => {
    if (o.json) console.log(JSON.stringify({ ok: false, error: { message } })); else console.error(message);
    process.exit(1);
  };
  const key = findKey(o);
  if (!key) return fail(NO_KEY);
  const res = await fetch(`${base}${which === "claim" ? "/v1/store/claim_link" : "/v1/go_live_links"}`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "user-agent": USER_AGENT }, body: "{}",
  }).catch((e) => fail(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`));
  const body: any = await res!.json().catch(() => null);
  if (res!.status === 404) return fail(`${base} has no ${which} links (HTTP 404): it's an older version of the API, or the base URL is wrong.`);
  if (!res!.ok || !body?.url) return fail(body?.error?.message ?? `Request failed (HTTP ${res!.status})`);
  const what = which === "claim" ? "the claim page (sign in there to become the store's owner)" : "the go-live page (the store owner signs in, presses Go live and connects Stripe there)";
  const opened = o.print ? false : await openBrowser(body.url);
  if (which === "claim") {
    if (o.json) { console.log(JSON.stringify({ ok: true, opened, ...(opened ? {} : { url: body.url }) })); return; }
    if (opened) console.log(`✓ Opened ${what} in your browser. The link works once.`);
    else console.log(`${o.print ? "" : "Couldn't open a browser here. "}Open this link in the store owner's browser. It logs them in, so don't share it:\n  ${body.url}`);
    return;
  }

  if (!o.json) {
    if (opened) console.log(`✓ Opened ${what} in your browser. The link works once.`);
    else console.log(`${o.print ? "" : "Couldn't open a browser here. "}Open this link in the store owner's browser. It logs them in, so don't share it:\n  ${body.url}`);
  }
  // The API's own words for the owner (older APIs don't send them).
  const tellOwner = typeof body.tell_owner === "string" ? body.tell_owner : null;
  if (!o.json && tellOwner) console.log(`\nTell the store owner:\n  ${tellOwner}`);
  const status = shouldWait(o, !!process.stdout.isTTY) ? await waitForOwner(base, key, !o.json) : (await goLiveStatus(base, key)).data;
  if (o.json) { console.log(JSON.stringify({ ok: true, opened, ...(opened ? {} : { url: body.url }), ...(tellOwner ? { tell_owner: tellOwner } : {}), status, next_steps: GO_LIVE_NEXT })); return; }
  console.log(`\n${GO_LIVE_NEXT}`);
}

const GO_LIVE_NEXT = "Next: check progress with `npx commerceforai status` (or go_live_status) until the owner has connected Stripe. If your site calls CommerceForAI, then: put the Live key in production as COMMERCEFORAI_API_KEY (keep the cfa_test_ key in .env.local), create any webhooks again with the Live key and set the new COMMERCEFORAI_WEBHOOK_SECRET, redeploy, and run check_storefront.";

type GoLiveStep = { key: string; status: string; title: string; message: string; fix_url: string | null };
type GoLive = OwnerState & { test_key_maybe_in_use?: boolean; status: "not_live" | "setup_needed" | "live"; taking_payments?: boolean; live_store_id: string | null; steps: GoLiveStep[]; next_step: GoLiveStep | null };

/** Go-live progress. data is null when it couldn't be read; http_status says why (404: an older API without it). */
async function goLiveStatus(base: string, key: string): Promise<{ data: GoLive | null; http_status: number | null }> {
  try {
    const res = await fetch(`${base}/v1/store/go_live`, { headers: { authorization: `Bearer ${key}`, "user-agent": USER_AGENT } });
    return { data: res.ok ? ((await res.json()) as GoLive) : null, http_status: res.status };
  } catch { return { data: null, http_status: null }; }
}

const DONE_LABEL: Record<string, string> = {
  live_store: "Live store created", stripe: "Stripe connected", api_key: "Live API key in use",
  webhooks: "Webhooks set up on Live", emails: "Order emails send from your domain",
};

/**
 * Poll go-live progress every 5s for up to 20 minutes, printing each step as the owner finishes it.
 * Stops once the owner's part (live store + Stripe) is done. Ctrl-C stops waiting cleanly.
 */
async function waitForOwner(base: string, key: string, print: boolean): Promise<GoLive | null> {
  let { data: last } = await goLiveStatus(base, key);
  const seen = new Set((last?.steps ?? []).filter((s) => s.status === "done").map((s) => s.key));
  const ownerDone = (g: GoLive | null) => !!g && ["live_store", "stripe"].every((k) => g.steps.find((s) => s.key === k)?.status === "done");
  if (ownerDone(last)) return last;
  if (print) console.log("Waiting for the owner to go live and connect Stripe (up to 20 minutes; Ctrl-C to stop waiting)…");
  let stop = false;
  let wake: (() => void) | null = null;
  const onInt = () => { stop = true; wake?.(); };
  process.once("SIGINT", onInt);
  try {
    const until = Date.now() + 20 * 60_000;
    while (!stop && Date.now() < until) {
      await new Promise<void>((done) => {
        const t = setTimeout(done, 5000);
        wake = () => { clearTimeout(t); done(); };
      });
      if (stop) break;
      const { data: g } = await goLiveStatus(base, key);
      if (!g) continue;
      last = g;
      for (const s of g.steps) if (s.status === "done" && !seen.has(s.key)) { seen.add(s.key); if (print) console.log(`✓ ${DONE_LABEL[s.key] ?? s.title}`); }
      if (ownerDone(g)) break;
    }
    if (print && stop) console.log("\nStopped waiting. The link keeps working; check progress any time with `npx commerceforai status`.");
    else if (print && !ownerDone(last)) console.log("Still waiting on the owner. The link keeps working; check progress with `npx commerceforai status`.");
  } finally { process.removeListener("SIGINT", onInt); }
  return last;
}

/** Which store and mode this key is for, its other version, and what's left before real orders. */
async function status(o: Record<string, string | boolean>) {
  const base = String(o["base-url"] ?? process.env.COMMERCEFORAI_BASE_URL ?? "https://api.commerceforai.com").replace(/\/$/, "");
  const fail = (message: string): never => {
    if (o.json) console.log(JSON.stringify({ ok: false, error: { message } })); else console.error(message);
    process.exit(1);
  };
  const found = findKeyWithSource(o) ?? fail(NO_KEY);
  const get = async (path: string, optional = false) => {
    const res = await fetch(base + path, { headers: { authorization: `Bearer ${found.key}`, "user-agent": USER_AGENT } }).catch((e) => fail(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`));
    const json: any = await res.json().catch(() => null);
    if (res.status === 404 && optional) return null;
    if (!res.ok) fail(json?.error?.message ?? `HTTP ${res.status} on ${path}`);
    return json;
  };
  const [store, progress, setup] = await Promise.all([get("/v1/store"), goLiveStatus(base, found.key), get("/v1/setup_status", true)]);
  const golive = progress.data;
  const missing = [...(progress.http_status === 404 ? ["go-live progress"] : []), ...(setup ? [] : ["the setup checklist"])];
  const note = missing.length ? `This API is an older version that doesn't report ${missing.join(" or ")} (HTTP 404 from ${base}).`
    : golive ? null : `Couldn't read go-live progress${progress.http_status ? ` (HTTP ${progress.http_status})` : ""}. Try again.`;
  // Until a live store exists, the next step is the go-live link, which also makes the user the owner. Dashboard
  // pages open only for an owner, so don't print one unless the API says there is one.
  const goLiveCommand = withKeyFile("npx commerceforai go-live", keyFile(o));
  const notLive = store.mode === "test" && !store.live_store_id;
  const hasOwner = !notLive || golive?.claimed === true;
  const next: string | null = golive?.status === "live" ? null : notLive ? goLiveCommand : golive?.next_step?.fix_url ?? null;
  const todos = (setup?.items ?? []).filter((i: any) => i.status === "todo").slice(0, 3).map((t: any) =>
    (notLive && t.key === "go_live") || (!hasOwner && /\/dashboard\//.test(t.fix ?? "")) ? { ...t, fix: goLiveCommand } : t);
  const testKeyWarning = golive?.test_key_maybe_in_use
    ? "Checkouts are still being made with the Test key since the live store was created. If that's your public site, shoppers can't pay for real: set the Live store's key (cfa_live_…) as COMMERCEFORAI_API_KEY in production and redeploy."
    : null;
  if (o.json) {
    console.log(JSON.stringify({
      ok: true, key: { prefix: maskKey(found.key), source: found.source },
      store: { id: store.id, name: store.name, mode: store.mode, live_store_id: store.live_store_id ?? null, test_store_id: store.test_store_id ?? null },
      go_live: golive, todo: todos, next, ...(testKeyWarning ? { warnings: [testKeyWarning] } : {}), ...(note ? { note } : {}),
    }));
    return;
  }
  const modeName = store.mode === "live" ? "Live" : "Test";
  console.log(`Key:   ${maskKey(found.key)} (from ${found.source})`);
  console.log(`Store: ${store.name} (${store.id}), ${modeName}${store.mode === "test" ? ": test payments only" : ""}`);
  if (store.live_store_id) console.log(`Live version: ${store.live_store_id}. Your site needs that store's key (cfa_live_…) in production.`);
  if (store.test_store_id) console.log(`Test version: ${store.test_store_id}`);
  if (golive) {
    const label = golive.status === "live" ? "live and taking payments"
      : golive.status === "setup_needed" ? (golive.taking_payments ? "taking payments, a few launch steps left" : "live store created, not taking payments yet")
      : "not live yet";
    console.log(`\nGoing live: ${label}`);
    for (const s of golive.steps ?? []) console.log(`  ${s.status === "done" ? "✓" : s.status === "waiting" ? "…" : s.status === "optional" ? "○" : "•"} ${s.title}${s.status === "done" ? "" : `${s.status === "optional" ? " (optional)" : ""}: ${s.message}`}`);
  }
  if (next) console.log(`${golive ? "  " : "\n"}Next: ${notLive ? `run \`${next}\` (one page to sign in, ${golive?.claimed ? "go live" : "own the store"} and connect Stripe)` : next}`);
  if (testKeyWarning) console.log(`\n! ${testKeyWarning}`);
  if (note) console.log(`\n${note}`);
  if (todos.length) {
    console.log(`\nLeft before real orders:`);
    for (const t of todos) console.log(`  • ${t.key}: ${t.message}${t.fix ? `\n      Fix: ${t.fix}` : ""}`);
  } else if (setup) console.log(`\nNothing blocking in setup_status.`);
}

const fmt = (n: number, cur = "usd") => new Intl.NumberFormat("en-US", { style: "currency", currency: cur.toUpperCase() }).format(n / 100);

/** Runs a simulated test-mode purchase so an agent can prove checkout works without driving Stripe's page. */
async function testOrder(o: Record<string, string | boolean>) {
  const base = String(o["base-url"] ?? process.env.COMMERCEFORAI_BASE_URL ?? "https://api.commerceforai.com").replace(/\/$/, "");
  const fail = (message: string): never => {
    if (o.json) console.log(JSON.stringify({ ok: false, error: { message } })); else console.error(message);
    process.exit(1);
  };
  const key = findKey(o);
  if (!key) return fail(NO_KEY);
  if (!key.startsWith("cfa_test_")) return fail("test-order only runs on test stores (keys starting cfa_test_). Live stores take real payments.");
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "user-agent": USER_AGENT }, body: body === undefined ? undefined : JSON.stringify(body) })
      .catch((e) => fail(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`));
    const json: any = await res.json().catch(() => null);
    if (!res.ok) fail(json?.error?.message ?? `HTTP ${res.status} on ${path}`);
    return json;
  };
  const quantity = Math.max(1, Number(o.quantity ?? 1) || 1);
  let ids = typeof o.variant === "string" ? o.variant.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const products = await call("GET", "/v1/products?limit=100");
  if (!ids.length) {
    for (const p of products.data ?? []) {
      if (p.active === false) continue;
      const v = (p.variants ?? []).find((v: any) => !v.recurring && (v.inventory?.available == null || v.inventory.available >= quantity));
      if (v) ids.push(v.id);
      if (ids.length >= 3) break;
    }
    if (!ids.length) fail("This store has no in-stock products yet. Create one first, e.g. commerce.products.create({ name, price, inventory }), then run test-order again.");
  }
  // Products that need text from the customer (metadata.custom_fields) get sample text.
  const sample = (variantId: string) => {
    const p = (products.data ?? []).find((x: any) => (x.variants ?? []).some((v: any) => v.id === variantId));
    const fields = String(p?.metadata?.custom_fields ?? "").split(",").map((f: string) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 10);
    return fields.length ? { properties: Object.fromEntries(fields.map((f: string) => [f, "Sample"])) } : {};
  };
  const sim = await call("POST", "/v1/simulate/order", { items: ids.map((variant_id) => ({ variant_id, quantity, ...sample(variant_id) })), ...(o.fulfill ? { fulfill: true } : {}) });
  // The API says what the user should know. Older ones don't, so work it out from go-live progress.
  const said = typeof sim.tell_user === "string" && sim.tell_user.trim() ? sim.tell_user : tellUser((await goLiveStatus(base, key)).data);
  const tell = said ? withKeyFile(said, keyFile(o)) : null;
  if (o.json) { console.log(JSON.stringify({ ok: true, ...sim, ...(tell ? { tell_user: oneLine(tell) } : {}) })); return; }
  const ord = sim.order;
  console.log(`✓ Test purchase succeeded: order #${ord.number} (${ord.id}) is ${ord.status}, total ${fmt(ord.total, ord.currency)}`);
  for (const it of ord.items ?? []) console.log(`    ${it.quantity} × ${it.product_name}${it.variant_name && it.variant_name !== "Default" ? ` (${it.variant_name})` : ""}`);
  if (sim.events?.length) console.log(`  Events: ${sim.events.join(", ")}`);
  for (const w of sim.webhooks ?? []) console.log(`  Webhook ${w.url}: ${w.deliveries} deliver${w.deliveries === 1 ? "y" : "ies"}`);
  for (const e of sim.emails_that_would_send ?? []) console.log(`  A real order would email: ${e.subject}${e.to ? ` (to ${e.to})` : ""}`);
  for (const n of sim.notes ?? []) console.log(`  Note: ${n}`);
  if (tell) console.log(`\n${tellUserBlock(tell)}`);
}

/** Saves every resource the store's key can read to ./commerceforai-export-<date>/ (or --out). */
async function exportStore(o: Record<string, string | boolean>) {
  const base = String(o["base-url"] ?? process.env.COMMERCEFORAI_BASE_URL ?? "https://api.commerceforai.com").replace(/\/$/, "");
  const fail = (message: string): never => { console.error(message); process.exit(1); };
  const key = findKey(o) ?? fail(NO_KEY);
  const get = async (path: string) => {
    const res = await fetch(base + path, { headers: { authorization: `Bearer ${key}`, "user-agent": USER_AGENT } }).catch((e) => fail(`Couldn't reach ${base}: ${e instanceof Error ? e.message : e}`));
    const json: any = await res.json().catch(() => null);
    if (!res.ok) fail(json?.error?.message ?? `HTTP ${res.status} on ${path}`);
    return json;
  };
  const all = async (path: string, paging: "cursor" | "page" | "none") => {
    const out: any[] = [];
    if (paging === "none") return (await get(path)).data ?? [];
    for (let n = 1, after = ""; n < 10_000; n++) {
      const sep = path.includes("?") ? "&" : "?";
      const body = await get(`${path}${sep}limit=100${paging === "page" ? `&page=${n}` : after ? `&starting_after=${after}` : ""}`);
      const data: any[] = body.data ?? [];
      out.push(...data);
      const more = body.has_more ?? data.length === 100;
      if (!more || !data.length) break;
      after = data[data.length - 1].id;
    }
    return out;
  };
  const dir = resolve(String(o.out ?? `commerceforai-export-${new Date().toISOString().slice(0, 10)}`));
  mkdirSync(dir, { recursive: true });
  const parts: [string, () => Promise<unknown>][] = [
    ["store", () => get("/v1/store")],
    ["products", () => all("/v1/products", "cursor")],
    ["orders", () => all("/v1/orders", "cursor")],
    ["customers", () => all("/v1/customers", "page")],
    ["returns", () => all("/v1/returns", "cursor")],
    ["collections", () => all("/v1/collections", "none")],
    ["discounts", () => all("/v1/discounts", "none")],
    ["subscriptions", () => all("/v1/subscriptions", "cursor")],
    ["gift_cards", () => all("/v1/gift_cards", "cursor")],
    ["draft_orders", () => all("/v1/draft_orders", "cursor")],
  ];
  for (const [name, load] of parts) {
    const data = await load();
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(data, null, 2) + "\n");
    console.log(`✓ ${name}.json${Array.isArray(data) ? ` (${data.length})` : ""}`);
  }
  console.log(`\nSaved to ${dir}. It contains customer details: keep it private and out of git.
Payments, payouts and card data live in your own Stripe account and stay there.`);
}

const { o, pos } = parse(process.argv.slice(2));
if (o.help || !pos[0]) { console.log(HELP); process.exit(pos[0] ? 0 : o.help ? 0 : 1); }
if (pos[0] === "init") await init(o);
else if (pos[0] === "claim" || pos[0] === "go-live") await openOwnerLink(pos[0], o);
else if (pos[0] === "status") await status(o);
else if (pos[0] === "test-order") await testOrder(o);
else if (pos[0] === "export") await exportStore(o);
else { console.error(`Unknown command "${pos[0]}".\n\n${HELP}`); process.exit(1); }

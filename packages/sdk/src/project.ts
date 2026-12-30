/** What init works out about the project it runs in. Kept out of cli.ts (which runs on import) so it can be tested. */
import { basename, dirname, resolve } from "node:path";

// Folder and package names that say nothing about the shop.
const GENERIC = new Set(("app application apps astro baseline build client code demo desktop dev developer development documents downloads example frontend "
  + "home landing main marketing my-app my-astro-app my-nextjs-app my-project my-site my-store my-website new next next-app nextjs packages private project projects public "
  + "repo repos sandbox shop site sites source src starter store storefront template temp test tmp ui untitled user users var web webapp website work workspace www").split(" "));

const slug = (s: string) => s.replace(/^@[^/]+\//, "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");

/** "third-bell-coffee" → "Third Bell Coffee". Names someone already wrote with capitals or spaces stay as they are. */
const title = (s: string) => {
  const name = s.replace(/^@[^/]+\//, "").trim();
  return /[\p{Lu}\s]/u.test(name) ? name : name.split(/[-_.]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
};

/**
 * A store name from the project: its package.json name, else its folder, else the folder above, skipping names like
 * "site" or "my-app". Never the home folder or anything above it: that's the person's user name.
 */
export function storeName(packageName: unknown, dir: string, home: string): { name: string; from: string } | undefined {
  const ok = (s: string) => !!slug(s) && !GENERIC.has(slug(s)) && !/^(tmp|temp)-|^\d+$/.test(slug(s));
  if (typeof packageName === "string" && ok(packageName)) return { name: title(packageName).slice(0, 80), from: "package.json" };
  for (const folder of [resolve(dir), dirname(resolve(dir))]) {
    if (folder === "/" || `${resolve(home)}/`.startsWith(`${folder}/`)) return undefined;
    if (ok(basename(folder))) return { name: title(basename(folder)).slice(0, 80), from: "the folder name" };
  }
  return undefined;
}

/** Does this .gitignore cover the file? path: relative to the .gitignore, with forward slashes. The last matching line wins, as in git. */
export function gitignoreCovers(gitignore: string, path: string): boolean {
  let covered = false;
  for (const raw of gitignore.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const not = line.startsWith("!");
    if (not) line = line.slice(1);
    line = line.replace(/^\*\*\//, ""); // "in any folder", which a pattern without a slash means anyway
    const anchored = line.replace(/\/$/, "").includes("/");
    const body = line.replace(/^\/|\/$/g, "").split("**").map((part) => part.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")).join(".*");
    try {
      if (new RegExp(`${anchored ? "^" : "(^|/)"}${body}${line.endsWith("/") ? "/" : "(/|$)"}`).test(path)) covered = !not;
    } catch { /* a pattern we can't read: skip it */ }
  }
  return covered;
}

export type AstroLayout = { file: string; /** What Shop.astro passes to it. */ props: string };

// Names a site's main layout usually has, best guess first.
const LAYOUT_NAMES = ["layout", "baselayout", "base", "mainlayout", "main", "defaultlayout", "default", "sitelayout", "site", "rootlayout", "pagelayout", "page"];

/**
 * The host site's own layout among src/layouts/*.astro, if it's clear which one it is and the shop can fill it in:
 * a whole page (<html>) with a default <slot />, needing no props beyond a title and description.
 */
export function pickAstroLayout(files: { file: string; source: string }[]): AstroLayout | null {
  const usable = files.flatMap(({ file, source }): AstroLayout[] => {
    if (/^shop(document)?\.astro$/i.test(file) || !/<html[\s>]/i.test(source) || !/<slot\s*(\/>|>)/.test(source)) return [];
    const declared = /\b(?:interface\s+Props\b[^{=]*|type\s+Props\s*=\s*)\{([\s\S]*?)\}/.exec(source)?.[1];
    // Props from elsewhere (a content collection, another type): we can't tell what it needs.
    if (declared === undefined) return /\b(interface|type)\s+Props\b/.test(source) ? [] : [{ file, props: "title={title}" }];
    const props = [...declared.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").matchAll(/(?:^|[;,\n])\s*(\w+)(\??)\s*:/g)].map((m) => ({ name: m[1]!, optional: !!m[2] }));
    if (props.some((p) => !p.optional && p.name !== "title" && p.name !== "description")) return [];
    return [{
      file,
      props: [props.some((p) => p.name === "title") ? "title={title}" : "", props.some((p) => p.name === "description" && !p.optional) ? "description={title}" : ""].filter(Boolean).join(" "),
    }];
  });
  const rank = (l: AstroLayout) => { const i = LAYOUT_NAMES.indexOf(l.file.replace(/\.astro$/i, "").replace(/[-_]/g, "").toLowerCase()); return i < 0 ? Infinity : i; };
  const named = usable.filter((l) => rank(l) < Infinity).sort((a, b) => rank(a) - rank(b));
  return named[0] ?? (usable.length === 1 ? usable[0]! : null);
}

/** The template's Shop.astro, pointed at the host's layout. */
export const useAstroLayout = (shop: string, layout: AstroLayout) =>
  shop.replace('"./ShopDocument.astro"', JSON.stringify(`./${layout.file}`)).replace("<Layout title={title}>", `<Layout${layout.props ? ` ${layout.props}` : ""}>`);

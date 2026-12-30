import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { gitignoreCovers, pickAstroLayout, storeName, useAstroLayout } from "../src/project.js";

describe("store name", () => {
  const name = (pkg: unknown, dir: string) => storeName(pkg, dir, "/Users/lee")?.name;
  it("package.json first, then the folder, then the folder above", () => {
    expect(name("@acme/third-bell-coffee", "/Users/lee/code/x")).toBe("Third Bell Coffee");
    expect(name("site", "/Users/lee/code/good-boy")).toBe("Good Boy");
    expect(name("my-app", "/Users/lee/code/saltmarsh/site")).toBe("Saltmarsh");
    expect(name(undefined, "/Users/lee/code/Salt & Marsh")).toBe("Salt & Marsh");
  });
  it("leaves it to the API rather than use a generic name, or the person's user name", () => {
    expect(name("site", "/Users/lee/site")).toBeUndefined();
    expect(name("app", "/Users/lee")).toBeUndefined();
    expect(name("web", "/Users/lee/projects/web")).toBeUndefined();
    expect(name(42, "/")).toBeUndefined();
  });
});

describe("is the key file ignored", () => {
  it("the patterns people use", () => {
    for (const g of [".env.local", ".env*", ".env.*", "*.local", "/.env.local", "node_modules\n.env*\n", "**/.env.local", ".env*.local"]) expect(gitignoreCovers(g, ".env.local"), g).toBe(true);
    expect(gitignoreCovers("keys/", "keys/shop.env")).toBe(true);
  });
  it("what doesn't cover it: Astro's own file, comments, a later exception", () => {
    for (const g of ["", ".env\n.env.production", "# .env.local", ".env*\n!.env.local", "dist/"]) expect(gitignoreCovers(g, ".env.local"), g).toBe(false);
  });
});

describe("the Astro site's own layout", () => {
  const page = (head = "") => `---\n${head}\n---\n<html><body><slot /></body></html>`;
  const pick = (files: Record<string, string>) => pickAstroLayout(Object.entries(files).map(([file, source]) => ({ file, source })));
  it("takes the usual names first, and passes the props it asks for", () => {
    expect(pick({ "Blog.astro": page(), "Layout.astro": page() })).toEqual({ file: "Layout.astro", props: "title={title}" });
    expect(pick({ "Base.astro": page("interface Props {\n  title: string;\n  description: string;\n  image?: string;\n}") })).toEqual({ file: "Base.astro", props: "title={title} description={title}" });
    expect(pick({ "Layout.astro": page("interface Props { wide?: boolean }") })?.props).toBe("");
  });
  it("doesn't guess: needs other props, no slot, not a whole page, or several it can't tell apart", () => {
    expect(pick({ "Layout.astro": page("interface Props { title: string; pubDate: Date }") })).toBeNull();
    expect(pick({ "Layout.astro": page("type Props = CollectionEntry<'blog'>['data'];") })).toBeNull();
    expect(pick({ "Layout.astro": "<html><body></body></html>", "Card.astro": "<div><slot /></div>" })).toBeNull();
    expect(pick({ "Post.astro": page(), "Docs.astro": page() })).toBeNull();
  });
  it("points the template at it", () => {
    const shop = readFileSync(fileURLToPath(new URL("../templates/astro/src/layouts/Shop.astro", import.meta.url)), "utf8");
    const out = useAstroLayout(shop, { file: "Base.astro", props: "title={title} description={title}" });
    expect(out).toContain('import Layout from "./Base.astro";');
    expect(out).toContain("<Layout title={title} description={title}>");
    expect(out).not.toContain("./ShopDocument.astro");
  });
});

/** The storefront templates' own logic, run as it ships. */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Product } from "../src/types.js";
import * as astro from "../templates/astro/src/lib/cart.js";
import * as next from "../templates/nextjs/app/shop/cart-lines.js";

// The templates import the published package name.
vi.mock("commerceforai", () => import("../src/index.js"));

const file = (f: string) => readFileSync(fileURLToPath(new URL(`../templates/${f}`, import.meta.url)), "utf8");
const product = (id: string, available: number | null, extra: object = {}) =>
  ({ id, name: id, active: true, images: [], metadata: {}, variants: [{ id: `var_${id}`, name: "Default", price: 1000, currency: "usd", active: true, recurring: null, inventory: { available } }], ...extra }) as unknown as Product;

describe("copies that must stay the same", () => {
  it("one stylesheet, one set of cart rules", () => {
    expect(file("astro/src/styles/shop.css")).toBe(file("nextjs/app/shop/shop.css"));
    expect(file("themes/utility/lib/cart-lines.ts")).toBe(file("nextjs/app/shop/cart-lines.ts"));
    const rules = (s: string) => s.slice(s.indexOf("/** properties:"), s.indexOf("\n// ---------- the cart cookie") + 1 || undefined).trim();
    expect(rules(file("astro/src/lib/cart.ts"))).toBe(rules(file("nextjs/app/shop/cart-lines.ts")));
  });
  it("the shop paints no page background, and says which variables it takes", () => {
    const css = file("nextjs/app/shop/shop.css");
    expect(css).not.toMatch(/font-family|(^|[\s}])(html|body)\b[^{}*]*\{/);
    for (const v of css.matchAll(/var\((--cfa-[\w-]+)/g)) expect(css.slice(0, css.indexOf("*/")), v[1]).toContain(`${v[1]}:`);
  });
});

for (const [name, cart] of [["nextjs", next], ["astro", astro]] as const) describe(`${name} cart`, () => {
  const line = (id: string, quantity = 1, properties?: Record<string, string>) => ({ variant_id: `var_${id}`, quantity, ...(properties ? { properties } : {}) });

  it("reuses a checkout only for exactly the same cart, in any order", () => {
    expect(cart.sameItems([line("a"), line("b", 2, { x: "1", y: "2" })], [line("b", 2, { y: "2", x: "1" }), line("a")])).toBe(true);
    expect(cart.sameItems([line("a")], [line("a", 2)])).toBe(false);
    expect(cart.sameItems([line("a", 1, { Name: "Rex" })], [line("a", 1, { Name: "Max" })])).toBe(false);
    expect(cart.sameItems([line("a"), line("a", 1, { Name: "Rex" })], [line("a")])).toBe(false);
  });
  it("says what's sold out, short or gone, and blocks the checkout", () => {
    const v = cart.cartView([line("none"), line("few", 3), line("gone"), line("free", 50)], [product("none", 0), product("few", 2), product("free", null)]);
    expect(v.lines.map((l) => l.note)).toEqual([expect.stringMatching(/^None left/), expect.stringMatching(/^Only 2 left/), expect.stringMatching(/isn't sold any more/), ""]);
    expect(v).toMatchObject({ blocked: true, subtotal: 54_000, currency: "usd" });
  });
  it("counts the same item on two lines together", () => {
    expect(cart.cartView([line("a", 1, { Name: "Rex" }), line("a", 1, { Name: "Max" })], [product("a", 1)]).blocked).toBe(true);
  });
  it("doesn't block a shopper on stock their own open checkout holds", () => {
    expect(cart.cartView([line("last")], [product("last", 0)]).blocked).toBe(true);
    expect(cart.cartView([line("last")], [product("last", 0)], true).blocked).toBe(false);
  });
  it("turns API errors into the shopper's words, and never shows the rest", () => {
    const say = (e: Parameters<typeof cart.checkoutProblem>[0]) => {
      const q = new URLSearchParams(cart.checkoutProblem(e));
      return cart.problemText(q.get("problem"), q.get("item") ? "Field tee" : "", Number(q.get("left")));
    };
    expect(say({ type: "out_of_stock", message: "x", variant_id: "var_a", available: 0 })).toMatch(/^Field tee: the last one is sold/);
    expect(say({ type: "out_of_stock", message: "x", variant_id: "var_a", available: 2 })).toMatch(/^Field tee: only 2 left/);
    expect(say({ type: "invalid_request", message: "Gift cards can't be bought in the same checkout as a subscription" })).toMatch(/paid for separately/);
    expect(say({ type: "invalid_request", message: "x", variant_id: "var_a", missing_properties: ["Name"] })).toMatch(/need some text/);
    expect(say({ type: "stripe_error", message: "No such account acct_123" })).toMatch(/^Checkout isn't available right now/);
    expect(cart.problemText("<script>")).toMatch(/^Checkout isn't available/);
    expect(cart.problemText(undefined)).toBe("");
  });
});

describe("product addresses", () => {
  let server: Server;
  const tee = product("pr_tee", 3, { metadata: { handle: "field-tee" } }), plain = product("pr_plain", null), old = product("pr_old", 1, { active: false });
  const many = Array.from({ length: 150 }, (_, i) => product(`pr_${i}`, 1));
  let ignoresFilter = false;
  type Lib = typeof import("../templates/nextjs/lib/commerce.js");
  const libs: Record<string, Lib> = {};

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url!, "http://x"), id = url.pathname.split("/")[3];
      const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
      if (id) { const p = [tee, plain, old].find((x) => x.id === id); return id === "broken" ? send(400, { error: { type: "invalid_request", message: "no" } }) : p ? send(200, p) : send(404, { error: { type: "not_found", message: "no" } }); }
      const handle = url.searchParams.get("metadata[handle]");
      if (handle) return send(200, { data: ignoresFilter ? [plain, tee] : [tee].filter((p) => p.metadata.handle === handle), has_more: false });
      const from = many.findIndex((p) => p.id === url.searchParams.get("starting_after")) + 1;
      send(200, { data: many.slice(from, from + 100), has_more: from + 100 < many.length });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    vi.stubEnv("COMMERCEFORAI_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv("COMMERCEFORAI_API_KEY", "cfa_test_x");
    libs.nextjs = await import("../templates/nextjs/lib/commerce.js");
    libs.astro = await import("../templates/astro/src/lib/commerce.js") as unknown as Lib;
  });
  afterAll(() => { server.close(); vi.unstubAllEnvs(); });

  it.each(["nextjs", "astro"])("%s: links by handle when there is one, and finds the product by handle or ID", async (name) => {
    const { productPath, findProduct } = libs[name]!;
    expect(productPath(tee)).toBe("/shop/field-tee");
    expect(productPath(plain)).toBe("/shop/pr_plain");
    expect(productPath({ id: "pr_1", metadata: { handle: "cart" } })).toBe("/shop/pr_1"); // the cart page's own address
    for (const at of ["field-tee", "pr_tee"]) expect((await findProduct(at)).product?.id).toBe("pr_tee");
    ignoresFilter = true;
    expect((await findProduct("field-tee")).product?.id).toBe("pr_tee");
    expect((await findProduct("nope")).product).toBeNull();
    ignoresFilter = false;
    expect(await findProduct("pr_old")).toEqual({ product: null, error: null }); // archived
    expect(await findProduct("nope")).toEqual({ product: null, error: null });
    expect((await findProduct("broken")).error).toBeTruthy(); // not the same as "no such product"
  });
  it.each(["nextjs", "astro"])("%s: lists past the first 100 products", async (name) => {
    expect((await libs[name]!.listProducts()).products).toHaveLength(150);
  });
  it("stock notes", () => {
    const note = (n: number | null) => libs.nextjs!.stockNote(product("x", n).variants[0]!);
    expect([null, 6, 5, 1, 0].map(note)).toEqual(["", "", "Only 5 left", "Only 1 left", "Sold out"]);
  });
});

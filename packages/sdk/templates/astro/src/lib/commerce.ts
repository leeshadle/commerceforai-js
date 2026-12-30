// CommerceForAI client for server code (.astro frontmatter, endpoints). The API key is a secret: never use it in a <script>.
import { Commerce, type Product, type Variant } from "commerceforai";

// Your host's settings come first: Astro copies .env files into the build, and yours may hold the test key.
const host = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const key = host.COMMERCEFORAI_API_KEY || import.meta.env.COMMERCEFORAI_API_KEY;
export const baseUrl: string = (host.COMMERCEFORAI_BASE_URL || import.meta.env.COMMERCEFORAI_BASE_URL || "https://api.commerceforai.com").replace(/\/$/, "");
if (!key) console.warn("COMMERCEFORAI_API_KEY is not set. Run `npx commerceforai init` or add it to .env.local.");

export const commerce = new Commerce(key || "cfa_test_missing", { baseUrl });

/** The store's name and its customer account page ("My orders"), loaded once per server process. */
let storeInfo: Promise<{ name: string; accountUrl: string | null }> | null = null;
export function store() {
  storeInfo ??= commerce.store.get().then(({ data }) => {
    if (!data) storeInfo = null; // Try again next time.
    return { name: data?.name ?? "Shop", accountUrl: (data as { customer_account_url?: string } | null)?.customer_account_url ?? null };
  });
  return storeInfo;
}

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/** How often a subscription charges, to put after its price: " a month", " every 2 weeks". Empty for one-time items. */
export const per = (r: { interval: string; interval_count: number } | null | undefined) =>
  !r ? "" : r.interval_count === 1 ? ` a ${r.interval}` : ` every ${r.interval_count} ${r.interval}s`;

/** Text the customer must type for this product (an engraving, a name): the product's metadata.custom_fields, "Pet name, Phone number". */
export const customFields = (p: { metadata?: Record<string, unknown> | null }): string[] =>
  String(p.metadata?.custom_fields ?? "").split(",").map((f) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 10);

/** "Sold out", "Only 3 left" (5 or fewer), or "" when there's plenty or stock isn't counted. */
export function stockNote(v: Variant): string {
  const left = v.inventory.available;
  return left === null || left > 5 ? "" : left > 0 ? `Only ${left} left` : "Sold out";
}
export const inStock = (v: Variant) => v.inventory.available === null || v.inventory.available > 0;

// Pages with their own address under /shop, which a product can't use.
const TAKEN = new Set(["cart", "orders", "thanks"]);
/**
 * A product's address. IDs change when a store goes from test to live, so give products a handle and links keep working:
 * metadata: { handle: "trail-tee" } makes /shop/trail-tee. Without one it's the ID.
 */
export function productPath(p: Pick<Product, "id" | "metadata">): string {
  const handle = p.metadata?.handle?.trim();
  return `/shop/${encodeURIComponent(handle && !TAKEN.has(handle) ? handle : p.id)}`;
}

/** Everything on sale (up to 1,000 products). */
export async function listProducts() {
  const products: Product[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await commerce.products.list({ active: true, limit: 100, starting_after: products.at(-1)?.id });
    if (error) return { products, error };
    products.push(...data.data);
    if (!data.has_more) break;
  }
  return { products: products.filter((p) => p.variants.some((v) => v.active)), error: null };
}

/** The product at /shop/<handle or ID>. product and error are both null when there's no such product on sale. */
export async function findProduct(handleOrId: string) {
  // Handles first: an old ID in a link still works, and a handle never has to look like one.
  const byHandle = await commerce.products.list({ active: true, limit: 100, metadata: { handle: handleOrId } });
  const match = byHandle.data?.data.find((p) => p.metadata.handle === handleOrId);
  if (match) return { product: match, error: null };
  const { data, error } = await commerce.products.get(handleOrId);
  if (error && error.type !== "not_found") return { product: null, error };
  return { product: data?.active && data.variants.some((v) => v.active) ? data : null, error: null };
}

/** A checkout that can still be paid. Its stock is held for this shopper, so send them back to it rather than start another. */
export async function openCheckout(id: string | undefined) {
  if (!id) return null;
  const { data } = await commerce.checkouts.get(id);
  if (data?.status !== "open" || !data.url) return null;
  const minutes = Math.ceil((Date.parse(data.expires_at) - Date.now()) / 60_000);
  return minutes > 0 ? { url: data.url, items: data.items, minutes } : null;
}

/**
 * The shopper changed their cart, so an unpaid checkout for the old one is over: end it, or its hold would count against
 * them. If it was paid a moment ago this does nothing, and the thank-you page still finds the order.
 */
export async function endCheckout(id: string | undefined) {
  if (await openCheckout(id)) await commerce.checkouts.expire(id!);
}

/** Order lookup needs both the order number and the email it was placed with. */
export async function lookUpOrder(form: FormData) {
  const number = String(form.get("number") ?? "").replace(/^#/, "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^\d{1,9}$/.test(number) || !email) return { order: null, error: "Enter your order number and email." };
  const { data, error } = await commerce.orders.get(Number(number));
  if (error && error.type !== "not_found") return { order: null, error: "We can't look up orders right now. Please try again in a minute." };
  if (!data || (data.email ?? "").toLowerCase() !== email) return { order: null, error: "We couldn't find that order. Check the number and email." };
  return { order: data, error: null };
}

// CommerceForAI client for server code. The API key is a secret: never import this from a "use client" file.
// With no COMMERCEFORAI_API_KEY the theme runs on demo products, so it can be previewed without a store.
import { Commerce } from "commerceforai";
import type { Product } from "commerceforai";
import { demoProducts } from "./demo";

const key = process.env.COMMERCEFORAI_API_KEY;
const client = key ? new Commerce(key) : null;
export const isDemo = !client;

export async function listProducts(): Promise<Product[]> {
  if (!client) return demoProducts;
  const products: Product[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await client.products.list({ active: true, limit: 100, starting_after: products.at(-1)?.id });
    if (error) throw new Error(error.message);
    products.push(...data.data);
    if (!data.has_more) break;
  }
  return products.filter((p) => p.variants.some((v) => v.active));
}

/**
 * A product's address. IDs change when a store goes from test to live, so give products a handle and links keep working:
 * metadata: { handle: "trail-tee" } makes /products/trail-tee. Without one it's the ID.
 */
export const productPath = (p: Pick<Product, "id" | "metadata">) => `/products/${encodeURIComponent(p.metadata?.handle?.trim() || p.id)}`;

/** The product at /products/<handle or ID>, or null when there's no such product on sale. */
export async function getProduct(handleOrId: string): Promise<Product | null> {
  if (!client) return demoProducts.find((p) => p.id === handleOrId) ?? null;
  const byHandle = await client.products.list({ active: true, limit: 100, metadata: { handle: handleOrId } });
  const match = byHandle.data?.data.find((p) => p.metadata.handle === handleOrId);
  if (match) return match;
  const { data, error } = await client.products.get(handleOrId);
  if (error && error.type !== "not_found") throw new Error(error.message);
  return data?.active && data.variants.some((v) => v.active) ? data : null;
}

/** A checkout that can still be paid. Its stock is held for this shopper, so send them back to it rather than start another. */
export async function openCheckout(id: string | undefined) {
  if (!client || !id) return null;
  const { data } = await client.checkouts.get(id);
  if (data?.status !== "open" || !data.url) return null;
  const minutes = Math.ceil((Date.parse(data.expires_at) - Date.now()) / 60_000);
  return minutes > 0 ? { url: data.url, items: data.items, minutes } : null;
}

/**
 * The shopper changed their cart, so an unpaid checkout for the old one is over: end it, or its hold would count against
 * them. If it was paid a moment ago this does nothing, and the thank-you page still finds the order.
 */
export async function endCheckout(id: string | undefined) {
  if (client && await openCheckout(id)) await client.checkouts.expire(id!);
}

/** What came of a checkout, for the thank-you page. order is null until Stripe confirms the payment (a second or two). */
export async function getCheckoutResult(checkoutId: string | undefined) {
  if (!client || !checkoutId) return { checkout: null, order: null };
  const { data: checkout } = await client.checkouts.get(checkoutId);
  const { data: order } = checkout?.order_id ? await client.orders.get(checkout.order_id) : { data: null };
  return { checkout, order };
}

export async function createCheckout(items: { variant_id: string; quantity: number; properties?: Record<string, string> }[], origin: string) {
  if (!client) return { id: null, url: null, error: null };
  const { data, error } = await client.checkouts.create({
    items,
    success_url: `${origin}/thanks`,
    cancel_url: `${origin}/cart`,
  });
  return { id: data?.id ?? null, url: data?.url ?? null, error };
}

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/** How often a subscription charges, to put after its price: " a month", " every 2 weeks". Empty for one-time items. */
export const per = (r: { interval: string; interval_count: number } | null | undefined) =>
  !r ? "" : r.interval_count === 1 ? ` a ${r.interval}` : ` every ${r.interval_count} ${r.interval}s`;

/** Text the customer must type for this product (an engraving, a name): the product's metadata.custom_fields, "Pet name, Phone number". */
export const customFields = (p: { metadata?: Record<string, unknown> | null }): string[] =>
  String(p.metadata?.custom_fields ?? "").split(",").map((f) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 10);

export const fromPrice = (p: Product) => {
  const prices = p.variants.filter((v) => v.active).map((v) => v.price);
  const min = Math.min(...prices);
  const cheapest = p.variants.find((v) => v.active && v.price === min);
  return { min, varies: Math.max(...prices) !== min, currency: cheapest?.currency ?? "usd", recurring: cheapest?.recurring ?? null };
};

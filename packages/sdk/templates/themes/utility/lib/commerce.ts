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
  const { data, error } = await client.products.list({ active: true, limit: 100 });
  if (error) throw new Error(error.message);
  return data.data.filter((p) => p.variants.some((v) => v.active));
}

export async function getProduct(id: string): Promise<Product | null> {
  if (!client) return demoProducts.find((p) => p.id === id) ?? null;
  const { data } = await client.products.get(id);
  return data && data.active ? data : null;
}

/** What came of a checkout, for the thank-you page. order is null until Stripe confirms the payment (a second or two). */
export async function getCheckoutResult(checkoutId: string | undefined) {
  if (!client || !checkoutId) return { checkout: null, order: null };
  const { data: checkout } = await client.checkouts.get(checkoutId);
  const { data: order } = checkout?.order_id ? await client.orders.get(checkout.order_id) : { data: null };
  return { checkout, order };
}

export async function createCheckout(items: { variant_id: string; quantity: number; properties?: Record<string, string> }[], origin: string) {
  if (!client) return { id: null, url: null as string | null, error: "Demo mode: set COMMERCEFORAI_API_KEY to check out." };
  const { data, error } = await client.checkouts.create({
    items,
    success_url: `${origin}/thanks`,
    cancel_url: `${origin}/cart`,
  });
  return { id: data?.id ?? null, url: data?.url ?? null, error: error?.message ?? null };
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

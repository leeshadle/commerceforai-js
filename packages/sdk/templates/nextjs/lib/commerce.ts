// CommerceForAI client for server code (server components, server actions, route handlers).
// The API key is a secret: never import this file from a "use client" component.
import { Commerce } from "commerceforai";

if (!process.env.COMMERCEFORAI_API_KEY) {
  console.warn("COMMERCEFORAI_API_KEY is not set. Run `npx commerceforai init` or add it to .env.local.");
}

export const commerce = new Commerce(process.env.COMMERCEFORAI_API_KEY ?? "");

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/** How often a subscription charges, to put after its price: " a month", " every 2 weeks". Empty for one-time items. */
export const per = (r: { interval: string; interval_count: number } | null | undefined) =>
  !r ? "" : r.interval_count === 1 ? ` a ${r.interval}` : ` every ${r.interval_count} ${r.interval}s`;

/** Text the customer must type for this product (an engraving, a name): the product's metadata.custom_fields, "Pet name, Phone number". */
export const customFields = (p: { metadata?: Record<string, unknown> | null }): string[] =>
  String(p.metadata?.custom_fields ?? "").split(",").map((f) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 10);

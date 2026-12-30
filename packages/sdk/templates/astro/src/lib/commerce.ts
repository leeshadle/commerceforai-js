// CommerceForAI client for server code (.astro frontmatter, endpoints). The API key is a secret: never use it in a <script>.
import { Commerce } from "commerceforai";

const key = import.meta.env.COMMERCEFORAI_API_KEY ?? process.env.COMMERCEFORAI_API_KEY;
if (!key) console.warn("COMMERCEFORAI_API_KEY is not set. Run `npx commerceforai init` or add it to .env.");

export const commerce = new Commerce(key || "cfa_test_missing");

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/** How often a subscription charges, to put after its price: " a month", " every 2 weeks". Empty for one-time items. */
export const per = (r: { interval: string; interval_count: number } | null | undefined) =>
  !r ? "" : r.interval_count === 1 ? ` a ${r.interval}` : ` every ${r.interval_count} ${r.interval}s`;

/** Text the customer must type for this product (an engraving, a name): the product's metadata.custom_fields, "Pet name, Phone number". */
export const customFields = (p: { metadata?: Record<string, unknown> | null }): string[] =>
  String(p.metadata?.custom_fields ?? "").split(",").map((f) => f.trim().slice(0, 40)).filter(Boolean).slice(0, 10);

/** The store's name and its customer account page ("My orders"), loaded once per server process. */
let storeInfo: Promise<{ name: string; accountUrl: string | null }> | null = null;
export function store() {
  storeInfo ??= commerce.store.get().then(({ data }) => ({ name: data?.name ?? "Shop", accountUrl: (data as { customer_account_url?: string } | null)?.customer_account_url ?? null }));
  return storeInfo;
}

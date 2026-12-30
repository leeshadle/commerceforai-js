// Cart rules with no framework in them.
import type { AstroCookies } from "astro";
import type { CheckoutItem, ErrorResponse, Product, Variant } from "commerceforai";

/** properties: text the customer typed for this line, e.g. { "Pet name": "Rex" }. It's shown at checkout and saved on the order. */
export type CartLine = { variant_id: string; quantity: number; properties?: Record<string, string> };
type Item = Pick<CheckoutItem, "variant_id" | "quantity" | "properties">;

/** Two lines are the same only if the item and the customer's text both match. */
export const lineKey = (l: Item) => `${l.variant_id}|${JSON.stringify(Object.entries(l.properties ?? {}).sort())}`;

/** The customer's text from a form whose inputs are named "property:Pet name". */
export function formProperties(form: FormData): Record<string, string> | undefined {
  const entries = [...form].flatMap(([k, v]) => (k.startsWith("property:") && typeof v === "string" && v.trim() ? [[k.slice(9, 49), v.trim().slice(0, 120)] as const] : []));
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function addLine(lines: CartLine[], add: CartLine): CartLine[] {
  const same = lines.find((l) => lineKey(l) === lineKey(add));
  if (!same) return [...lines, add];
  return lines.map((l) => (l === same ? { ...l, quantity: Math.min(99, l.quantity + add.quantity) } : l));
}

/** Is this cart exactly what a checkout was made for? */
export function sameItems(a: Item[], b: Item[]) {
  const list = (items: Item[]) => items.map((l) => `${lineKey(l)}|${l.quantity}`).sort().join("\n");
  return list(a) === list(b);
}

/**
 * The cart with today's names, prices and stock. `note` says what stops a line from being bought ("" if nothing does).
 * holding: an open checkout already holds stock for exactly this cart, so what's left for others doesn't matter.
 */
export function cartView(cart: CartLine[], products: Product[], holding = false) {
  const found = new Map<string, { product: Product; variant: Variant }>();
  for (const product of products) for (const variant of product.variants) if (variant.active) found.set(variant.id, { product, variant });
  const lines = cart.map((line) => {
    const hit = found.get(line.variant_id);
    const available = hit?.variant.inventory.available ?? null;
    const wanted = cart.reduce((n, l) => (l.variant_id === line.variant_id ? n + l.quantity : n), 0);
    const note = !hit ? "This isn't sold any more. Remove it to check out."
      : holding || available === null || wanted <= available ? ""
      : available > 0 ? `Only ${available} left. Lower the quantity to check out.`
      : "None left right now. Remove it to check out.";
    return { ...line, key: lineKey(line), product: hit?.product, variant: hit?.variant, note };
  });
  return {
    lines,
    blocked: lines.some((l) => l.note),
    subtotal: lines.reduce((n, l) => n + (l.variant?.price ?? 0) * l.quantity, 0),
    currency: lines.find((l) => l.variant)?.variant?.currency ?? "usd",
    renews: lines.some((l) => l.variant?.recurring),
  };
}

/** Why a checkout couldn't start, as query parameters for the cart page. */
export function checkoutProblem(error: ErrorResponse | null): string {
  const item = typeof error?.variant_id === "string" ? error.variant_id : "";
  if (error?.type === "out_of_stock") return String(new URLSearchParams({ problem: "stock", item, left: String(error.available ?? 0) }));
  if (error?.missing_properties) return String(new URLSearchParams({ problem: "text", item }));
  if (error?.type === "invalid_request" && /subscription/i.test(error.message)) return "problem=separate";
  return "problem=checkout";
}

/** The same thing in the shopper's words. name: the item it's about, if known. */
export function problemText(problem: string | null | undefined, name = "", left = 0): string {
  const what = name ? `${name}: ` : "";
  if (!problem) return "";
  if (problem === "stock") return `${what}${left > 0 ? `only ${left} left` : "the last one is sold, or in someone else's checkout"}. You haven't been charged.`;
  if (problem === "text") return `${what}we need some text from you for this one. Remove it, then add it again from its page. You haven't been charged.`;
  if (problem === "separate") return "These have to be paid for separately: a subscription can't share a checkout with a gift card, or with a subscription on another schedule. Remove one, check out, then come back for the other.";
  return "Checkout isn't available right now. You haven't been charged, and your cart is saved. Please try again in a minute.";
}

const STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment", paid: "Paid, not shipped yet", fulfilled: "Shipped", cancelled: "Cancelled", refunded: "Refunded",
};
/** An order's status in words. */
export const orderStatus = (o: { status: string; fulfillment_status?: string }) =>
  o.status === "paid" && o.fulfillment_status === "partial" ? "Partly shipped" : STATUS[o.status] ?? o.status.replaceAll("_", " ");

// ---------- the cart cookie: no database needed ----------
const CART = "shop_cart";
/** Just the number of items, readable in the browser, so CartLink can show it on static pages too. */
const COUNT = "shop_count";
export const CHECKOUT = "shop_checkout";

export function readCart(cookies: AstroCookies): CartLine[] {
  try {
    const lines = (cookies.get(CART)?.json() ?? []) as CartLine[];
    return lines.filter((l) => typeof l.variant_id === "string" && Number.isInteger(l.quantity) && l.quantity > 0).slice(0, 50);
  } catch {
    return [];
  }
}

export function writeCart(cookies: AstroCookies, lines: CartLine[]) {
  const kept = lines.filter((l) => l.quantity > 0);
  const options = { sameSite: "lax", secure: import.meta.env.PROD, path: "/", maxAge: 60 * 60 * 24 * 30 } as const;
  cookies.set(CART, JSON.stringify(kept), { ...options, httpOnly: true });
  cookies.set(COUNT, String(kept.reduce((n, l) => n + l.quantity, 0)), options);
}

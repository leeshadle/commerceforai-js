// The cart lives in a cookie: no database needed.
import type { AstroCookies } from "astro";

/** properties: text the customer typed for this line, e.g. { "Pet name": "Rex" }. It's shown at checkout and saved on the order. */
export type CartLine = { variant_id: string; quantity: number; properties?: Record<string, string> };
/** Two lines are the same only if the item and the customer's text both match. */
export const lineKey = (l: CartLine) => `${l.variant_id}|${JSON.stringify(Object.entries(l.properties ?? {}).sort())}`;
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
const CART = "shop_cart";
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
  cookies.set(CART, JSON.stringify(lines.filter((l) => l.quantity > 0)), {
    httpOnly: true, sameSite: "lax", secure: import.meta.env.PROD, path: "/", maxAge: 60 * 60 * 24 * 30,
  });
}

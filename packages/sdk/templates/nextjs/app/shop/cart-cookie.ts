// The cart lives in a cookie: no database, works with server components and server actions.
import { cookies } from "next/headers";
import type { CartLine } from "./cart-lines";

export const CART_COOKIE = "shop_cart";
export const CHECKOUT_COOKIE = "shop_checkout";
/** Just the number of items, readable in the browser, so <CartLink /> can show it without making your pages dynamic. */
export const COUNT_COOKIE = "shop_count";

export async function readCart(): Promise<CartLine[]> {
  try {
    const raw = (await cookies()).get(CART_COOKIE)?.value;
    const lines = raw ? (JSON.parse(raw) as CartLine[]) : [];
    return lines.filter((l) => typeof l.variant_id === "string" && Number.isInteger(l.quantity) && l.quantity > 0).slice(0, 50);
  } catch {
    return [];
  }
}

export async function writeCart(lines: CartLine[]) {
  const jar = await cookies();
  const kept = lines.filter((l) => l.quantity > 0);
  const options = { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 } as const;
  jar.set(CART_COOKIE, JSON.stringify(kept), { ...options, httpOnly: true });
  jar.set(COUNT_COOKIE, String(kept.reduce((n, l) => n + l.quantity, 0)), options);
}

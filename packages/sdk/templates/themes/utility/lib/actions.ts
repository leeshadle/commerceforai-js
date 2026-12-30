"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { createCheckout, endCheckout, getCheckoutResult, isDemo, openCheckout } from "./commerce";
import { CHECKOUT_COOKIE, readCart, writeCart } from "./cart-cookie";
import { addLine, checkoutProblem, formProperties, lineKey, sameItems } from "./cart-lines";

const lastCheckout = async () => (await cookies()).get(CHECKOUT_COOKIE)?.value;

export async function addToCart(form: FormData) {
  const variant_id = String(form.get("variant_id") ?? "");
  const quantity = Math.max(1, Math.min(99, Number(form.get("quantity") ?? 1) || 1));
  if (!variant_id) return;
  const properties = formProperties(form);
  await writeCart(addLine(await readCart(), { variant_id, quantity, ...(properties ? { properties } : {}) }));
  await endCheckout(await lastCheckout());
  redirect("/cart");
}

export async function setQuantity(form: FormData) {
  const key = String(form.get("line") ?? "");
  const quantity = Math.max(0, Math.min(99, Number(form.get("quantity") ?? 0) || 0));
  const before = await readCart();
  await writeCart(before.map((l) => (lineKey(l) === key ? { ...l, quantity } : l)));
  if (before.some((l) => lineKey(l) === key && l.quantity !== quantity)) await endCheckout(await lastCheckout());
  redirect("/cart", RedirectType.replace); // Also drops an old "sold out" message from the address.
}

/** Send the customer to Stripe Checkout (hosted), via CommerceForAI. */
export async function checkout() {
  const cart = await readCart();
  if (!cart.length) redirect("/cart");
  if (isDemo) redirect("/cart?problem=demo");
  // Back from Stripe without paying, same cart: that checkout still holds the stock, so reopen it.
  const open = await openCheckout(await lastCheckout());
  if (open && sameItems(cart, open.items)) redirect(open.url);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const { id, url, error } = await createCheckout(cart, origin);
  if (!url) {
    console.error("CommerceForAI: checkout failed:", error?.type, error?.message); // The shopper gets plain words instead.
    redirect(`/cart?${checkoutProblem(error)}`);
  }
  if (id) (await cookies()).set(CHECKOUT_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 });
  redirect(url);
}

/** Empty the cart, but only once its checkout became an order, and only if it's still the cart that was paid for. */
export async function finishCheckout() {
  const { checkout: paid, order } = await getCheckoutResult(await lastCheckout());
  if (paid && order && sameItems(await readCart(), paid.items)) await writeCart([]);
}

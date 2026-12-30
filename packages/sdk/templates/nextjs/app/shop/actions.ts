"use server";

import { cookies, headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { commerce, endCheckout, lookUpOrder, money, openCheckout } from "../../lib/commerce";
import { CHECKOUT_COOKIE, readCart, writeCart } from "./cart-cookie";
import { addLine, checkoutProblem, formProperties, lineKey, orderStatus, sameItems } from "./cart-lines";

const lastCheckout = async () => (await cookies()).get(CHECKOUT_COOKIE)?.value;

export async function addToCart(form: FormData) {
  const variant_id = String(form.get("variant_id") ?? "");
  const quantity = Math.max(1, Math.min(99, Math.floor(Number(form.get("quantity") ?? 1)) || 1));
  if (!variant_id) return;
  const properties = formProperties(form);
  await writeCart(addLine(await readCart(), { variant_id, quantity, ...(properties ? { properties } : {}) }));
  await endCheckout(await lastCheckout());
  redirect("/shop/cart");
}

export async function setQuantity(form: FormData) {
  const key = String(form.get("line") ?? "");
  const quantity = Math.max(0, Math.min(99, Math.floor(Number(form.get("quantity") ?? 0)) || 0));
  const before = await readCart();
  await writeCart(before.map((l) => (lineKey(l) === key ? { ...l, quantity } : l)));
  if (before.some((l) => lineKey(l) === key && l.quantity !== quantity)) await endCheckout(await lastCheckout());
  redirect("/shop/cart", RedirectType.replace); // Also drops an old "sold out" message from the address.
}

/** Reserve stock and send the customer to Stripe Checkout. */
export async function checkout() {
  const cart = await readCart();
  if (!cart.length) redirect("/shop/cart");
  // Back from Stripe without paying, same cart: that checkout still holds the stock, so reopen it. A second one
  // would find the last item taken, by this same shopper.
  const open = await openCheckout(await lastCheckout());
  if (open && sameItems(cart, open.items)) redirect(open.url);

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const { data, error } = await commerce.checkouts.create({
    items: cart,
    success_url: `${origin}/shop/thanks`,
    cancel_url: `${origin}/shop/cart`,
  });
  if (error || !data?.url) {
    console.error("CommerceForAI: checkout failed:", error?.type, error?.message); // The shopper gets plain words instead.
    redirect(`/shop/cart?${checkoutProblem(error)}`);
  }
  (await cookies()).set(CHECKOUT_COOKIE, data.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 });
  redirect(data.url);
}

/** Empty the cart, but only once its checkout became an order, and only if it's still the cart that was paid for. */
export async function finishCheckout() {
  const id = await lastCheckout();
  const { data } = id ? await commerce.checkouts.get(id) : { data: null };
  if (data?.order_id && sameItems(await readCart(), data.items)) await writeCart([]);
}

export type LookupState = { error?: string; order?: { number: number; status: string; total: string; items: string[]; tracking: { carrier: string | null; number: string; url: string | null }[]; page: string | null } } | null;

export async function lookupOrder(_prev: LookupState, form: FormData): Promise<LookupState> {
  const { order, error } = await lookUpOrder(form);
  if (!order) return { error };
  return {
    order: {
      number: order.number, status: orderStatus(order), total: money(order.total, order.currency),
      items: order.items.map((i) => `${i.quantity} × ${i.product_name}${i.variant_name === "Default" ? "" : ` (${i.variant_name})`}`),
      tracking: order.shipments.flatMap((s) => (s.tracking_number ? [{ carrier: s.carrier, number: s.tracking_number, url: s.tracking_url }] : [])),
      page: order.tracking_page_url,
    },
  };
}

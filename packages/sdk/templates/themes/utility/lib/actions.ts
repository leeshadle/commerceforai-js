"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createCheckout } from "./commerce";
import { addLine, CHECKOUT_COOKIE, formProperties, lineKey, readCart, writeCart } from "./cart-cookie";

export async function addToCart(form: FormData) {
  const variant_id = String(form.get("variant_id") ?? "");
  const quantity = Math.max(1, Math.min(99, Number(form.get("quantity") ?? 1) || 1));
  if (!variant_id) return;
  const properties = formProperties(form);
  await writeCart(addLine(await readCart(), { variant_id, quantity, ...(properties ? { properties } : {}) }));
  redirect("/cart");
}

export async function setQuantity(form: FormData) {
  const key = String(form.get("line") ?? "");
  const quantity = Math.max(0, Math.min(99, Number(form.get("quantity") ?? 0) || 0));
  await writeCart((await readCart()).map((l) => (lineKey(l) === key ? { ...l, quantity } : l)));
  revalidatePath("/", "layout");
}

/** Send the customer to Stripe Checkout (hosted), via CommerceForAI. */
export async function checkout() {
  const cart = await readCart();
  if (!cart.length) redirect("/cart");
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const { id, url, error } = await createCheckout(cart, origin);
  if (!url) redirect(`/cart?error=${encodeURIComponent(error ?? "Checkout isn't available right now")}`);
  if (id) (await cookies()).set(CHECKOUT_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 });
  redirect(url);
}

export async function clearCart() {
  await writeCart([]);
}

import Link from "next/link";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { commerce, money } from "../../../lib/commerce";
import { CHECKOUT_COOKIE } from "../cart-cookie";
import { ClearCart } from "./clear-cart";

export const metadata = { title: "Thank you" };
type Search = Promise<{ try?: string }>;

export default function ThanksPage({ searchParams }: { searchParams: Search }) {
  return <Suspense fallback={<p className="cfa-wait" role="status">Loading…</p>}><Thanks searchParams={searchParams} /></Suspense>;
}

async function Thanks({ searchParams }: { searchParams: Search }) {
  const tries = Number((await searchParams).try) || 0;
  const checkoutId = (await cookies()).get(CHECKOUT_COOKIE)?.value;
  const { data: co } = checkoutId ? await commerce.checkouts.get(checkoutId) : { data: null };
  // Stripe tells us about the payment by webhook, usually within a second or two.
  const { data: order } = co?.order_id ? await commerce.orders.get(co.order_id) : { data: null };
  const findOrder = <>Paid already? Your confirmation is in your email, or <Link href="/shop/orders" className="cfa-link">find your order</Link>.</>;
  return (
    <div className="cfa-order">
      {order ? (
        <>
          <ClearCart />
          <h1 className="cfa-h1">Thank you!</h1>
          <p>Order #{order.number} is confirmed{order.email ? `. A receipt is on its way to ${order.email}` : ""}.</p>
          <ul className="cfa-rows">
            {order.items.map((i, n) => (
              <li key={n}><span>{i.quantity} × {i.product_name}{i.variant_name !== "Default" ? ` · ${i.variant_name}` : ""}</span><span>{money(i.unit_price * i.quantity, order.currency)}</span></li>
            ))}
            <li><strong>Total</strong><strong>{money(order.total, order.currency)}</strong></li>
          </ul>
        </>
      ) : !co || co.status === "expired" || co.status === "failed" ? (
        // Opened directly, or the checkout was never paid: nothing to confirm, and the cart stays as it is.
        <><h1 className="cfa-h1">No recent order</h1><p>{findOrder}</p></>
      ) : tries < 10 ? (
        <>
          <h1 className="cfa-h1">Confirming your payment</h1>
          <p className="cfa-notice" role="status">This page refreshes in a moment.</p>
          <meta httpEquiv="refresh" content={`3;url=/shop/thanks?try=${tries + 1}`} />
        </>
      ) : (
        <><h1 className="cfa-h1">No payment yet</h1><p>We haven&apos;t heard from Stripe about this order. {findOrder} If you didn&apos;t pay, your <Link href="/shop/cart" className="cfa-link">cart is still here</Link>.</p></>
      )}
      <Link href="/shop" className="cfa-button cfa-secondary">Keep shopping</Link>
    </div>
  );
}

import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { CHECKOUT_COOKIE } from "@/lib/cart-cookie";
import { getCheckoutResult } from "@/lib/commerce";
import { ClearCart } from "./clear-cart";

export const metadata = { title: "Thank you" };

// Stripe redirects here after payment; CommerceForAI records the order from Stripe's webhook.
export default function ThanksPage() {
  return (
    <div className="px-gutter py-32 text-center">
      <Suspense fallback={<div className="h-24" />}><Thanks /></Suspense>
      <Link href="/collection" className="btn btn-outline mt-8">Keep shopping</Link>
    </div>
  );
}

async function Thanks() {
  const { checkout, order } = await getCheckoutResult((await cookies()).get(CHECKOUT_COOKIE)?.value);
  if (order) return (
    <>
      <ClearCart />
      <h1 className="text-[40px]">Thank you.</h1>
      <p className="label mt-3 text-[13px]">Order #{order.number} is confirmed{order.email ? `. A receipt is on its way to ${order.email}` : ""}.</p>
    </>
  );
  // Opened directly, or never paid: nothing to confirm, and the cart stays as it is.
  if (!checkout || checkout.status === "expired") return (
    <>
      <h1 className="text-[40px]">No recent order.</h1>
      <p className="label mt-3 text-[13px]">Paid already? Your confirmation is in your email.</p>
    </>
  );
  return (
    <>
      <h1 className="text-[40px]">Thank you.</h1>
      <p className="label mt-3 text-[13px]">Confirming your payment. This page refreshes in a moment.</p>
      <meta httpEquiv="refresh" content="3" />
    </>
  );
}

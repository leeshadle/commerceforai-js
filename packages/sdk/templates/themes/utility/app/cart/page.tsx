import Link from "next/link";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { listProducts, money, openCheckout, per, productPath } from "@/lib/commerce";
import { checkout, setQuantity } from "@/lib/actions";
import { CHECKOUT_COOKIE, readCart } from "@/lib/cart-cookie";
import { cartView, problemText, sameItems } from "@/lib/cart-lines";

export const metadata = { title: "Cart" };

type Search = Promise<{ problem?: string; item?: string; left?: string }>;

export default function CartPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="h-screen" />}>
      <Cart searchParams={searchParams} />
    </Suspense>
  );
}

async function Cart({ searchParams }: { searchParams: Search }) {
  const [query, cart, products, jar] = await Promise.all([searchParams, readCart(), listProducts(), cookies()]);
  const open = cart.length ? await openCheckout(jar.get(CHECKOUT_COOKIE)?.value) : null;
  const holding = !!open && sameItems(cart, open.items);
  const { lines, blocked, subtotal, currency, renews } = cartView(cart, products, holding);
  const about = lines.find((l) => l.variant_id === query.item)?.product?.name;
  const problem = query.problem === "demo" ? "Demo mode: set COMMERCEFORAI_API_KEY to check out." : problemText(query.problem, about, Number(query.left) || 0);
  const minutes = open ? `${open.minutes} ${open.minutes === 1 ? "minute" : "minutes"}` : "";
  const heldEarlier = open && !holding && lines.some((l) => l.note && open.items.some((i) => i.variant_id === l.variant_id));

  return (
    <div className="px-gutter pt-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[40px] max-md:text-[30px]">Your cart</h1>
        <Link href="/collection" className="label text-[14px] normal-case tracking-[0.12em] text-ink underline underline-offset-4">Continue shopping</Link>
      </div>

      {problem ? <p role="alert" className="label mt-6 border border-ink p-3 text-[12px] text-ink">{problem}</p> : null}
      {holding ? <p className="mt-6 text-[14px] text-ink">You started a checkout, and we&apos;re holding these for you for about {minutes} more.</p> : null}
      {heldEarlier ? <p className="mt-6 text-[14px] text-ink">Some of this is held by a checkout you started earlier. <a href={open.url} className="underline underline-offset-4">Go back to that checkout</a>, or wait about {minutes} for it to be released.</p> : null}

      {!lines.length ? (
        <p className="label py-24 text-center">Your cart is empty.</p>
      ) : (
        <>
          <div className="label mt-8 grid grid-cols-[1fr_auto] border-b border-line pb-3 text-[10px] md:grid-cols-[1fr_220px_160px]">
            <span>Product</span>
            <span className="max-md:hidden">Quantity</span>
            <span className="text-right">Total</span>
          </div>
          {lines.map((l) => (
            <div key={l.key} className="grid grid-cols-[1fr_auto] items-start gap-y-4 border-b border-line py-10 md:grid-cols-[1fr_220px_160px]">
              <div className="flex gap-10 max-md:gap-4">
                <div className="relative h-[176px] w-[141px] shrink-0 border border-line bg-surface max-md:h-[110px] max-md:w-[88px]">
                  {l.product?.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.product.images[0]} alt="" className="absolute inset-0 h-full w-full object-contain p-3" />
                  ) : null}
                </div>
                <div className="label text-[13px] normal-case leading-[1.9] tracking-[0.08em]">
                  <p className="uppercase text-ink">{l.product ? <Link href={productPath(l.product)}>{l.product.name}</Link> : "Unavailable item"}</p>
                  {l.variant ? <p>{money(l.variant.price, currency)}{per(l.variant.recurring)}</p> : null}
                  {Object.entries({ ...l.variant?.options, ...l.properties }).map(([k, v]) => (
                    <p key={k}>{k}: {v}</p>
                  ))}
                  {l.note ? <p className="font-medium text-ink">{l.note}</p> : null}
                </div>
              </div>
              <form action={setQuantity} className="flex items-center gap-4 max-md:col-start-1">
                <input type="hidden" name="line" value={l.key} />
                <div className="flex h-[46px] items-center border border-ink">
                  <button name="quantity" value={l.quantity - 1} className="h-full w-11 text-ink" aria-label="Decrease">−</button>
                  <span className="w-8 text-center text-[14px] text-ink">{l.quantity}</span>
                  <button name="quantity" value={l.quantity + 1} className="h-full w-11 text-ink" aria-label="Increase">+</button>
                </div>
                <button name="quantity" value={0} className="label text-[11px] underline underline-offset-4">Remove</button>
              </form>
              <p className="text-right text-[17px] tracking-[0.08em] text-ink max-md:row-start-1 max-md:col-start-2">{l.variant ? money(l.variant.price * l.quantity, currency) : null}</p>
            </div>
          ))}
          <div className="ml-auto mt-14 text-right md:max-w-[350px]">
            <p className="flex items-baseline justify-end gap-5 text-ink">
              <span className="font-display text-[17px] uppercase tracking-[0.12em]">Estimated total</span>
              <span className="text-[17px] tracking-[0.08em]">{money(subtotal, currency)} {currency.toUpperCase()}</span>
            </p>
            <p className="mt-3 text-[13px] leading-snug tracking-[0.1em]">Taxes, discounts and shipping calculated at checkout.{renews ? " Subscriptions and their shipping renew until you cancel." : ""}</p>
            <form action={checkout} className="mt-6">
              <button className="btn btn-solid w-full" disabled={blocked}>{holding ? "Back to checkout" : "Check out"}</button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

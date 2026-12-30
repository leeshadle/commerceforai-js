import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { listProducts, money, openCheckout, per, productPath } from "../../../lib/commerce";
import { checkout, setQuantity } from "../actions";
import { CHECKOUT_COOKIE, readCart } from "../cart-cookie";
import { cartView, problemText, sameItems } from "../cart-lines";
import { CartChanged } from "../links";
import { ProductImage } from "../product-image";
import { SubmitButton } from "../submit-button";

export const metadata = { title: "Cart" };
type Search = Promise<{ problem?: string; item?: string; left?: string }>;

export default function CartPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <h1 className="cfa-h1">Cart</h1>
      <Suspense fallback={<p className="cfa-wait" role="status">Loading…</p>}><Cart searchParams={searchParams} /></Suspense>
    </>
  );
}

async function Cart({ searchParams }: { searchParams: Search }) {
  const [query, cart, jar] = await Promise.all([searchParams, readCart(), cookies()]);
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  if (!cart.length) return <div className="cfa-empty"><CartChanged count={0} /><p>Your cart is empty.</p><Link href="/shop" className="cfa-button">See all products</Link></div>;

  // Names, prices and stock are read now: the cart cookie holds only variant ids, quantities and the customer's text.
  const [{ products, error }, open] = await Promise.all([listProducts(), openCheckout(jar.get(CHECKOUT_COOKIE)?.value)]);
  if (error) return <p className="cfa-alert" role="alert">We can&apos;t show your cart right now, but it&apos;s saved. Please try again in a minute.</p>;
  const holding = !!open && sameItems(cart, open.items);
  const { lines, blocked, subtotal, currency, renews } = cartView(cart, products, holding);
  const about = lines.find((l) => l.variant_id === query.item)?.product?.name;

  return (
    <>
      <CartChanged count={count} />
      {query.problem ? <p className="cfa-alert" role="alert">{problemText(query.problem, about, Number(query.left) || 0)}</p> : null}
      {holding ? <p className="cfa-notice">You started a checkout, and we&apos;re holding these for you for about {open.minutes} more {open.minutes === 1 ? "minute" : "minutes"}.</p>
        : open && lines.some((l) => l.note && open.items.some((i) => i.variant_id === l.variant_id))
          ? <p className="cfa-notice">Some of this is held by a checkout you started earlier. <a href={open.url} className="cfa-link">Go back to that checkout</a>, or wait about {open.minutes} {open.minutes === 1 ? "minute" : "minutes"} for it to be released.</p> : null}
      <div className="cfa-cart">
        <ul>
          {lines.map((l) => {
            const name = l.product?.name ?? "Unavailable item";
            return (
              <li key={l.key} className="cfa-line">
                <ProductImage src={l.product?.images[0]} name={name} alt="" />
                <div>
                  <p className="cfa-title">{l.product ? <Link href={productPath(l.product)} className="cfa-card">{name}</Link> : name}</p>
                  {l.variant && l.variant.name !== "Default" ? <p className="cfa-small">{l.variant.name}</p> : null}
                  {Object.entries(l.properties ?? {}).map(([k, v]) => <p key={k} className="cfa-small">{k}: {v}</p>)}
                  {l.note ? <p className="cfa-stock">{l.note}</p> : null}
                </div>
                <p className="cfa-price">{l.variant ? <>{money(l.variant.price * l.quantity, currency)}{per(l.variant.recurring)}</> : null}</p>
                <form action={setQuantity} className="cfa-qty">
                  <input type="hidden" name="line" value={l.key} />
                  {l.variant ? (
                    <div className="cfa-steps">
                      <button name="quantity" value={l.quantity - 1} disabled={l.quantity <= 1} aria-label={`One less ${name}`}>−</button>
                      <span>{l.quantity}</span>
                      <button name="quantity" value={l.quantity + 1} disabled={l.quantity >= Math.min(99, l.variant.inventory.available ?? 99)} aria-label={`One more ${name}`}>+</button>
                    </div>
                  ) : null}
                  <button name="quantity" value={0} className="cfa-textbutton" aria-label={`Remove ${name}`}>Remove</button>
                </form>
              </li>
            );
          })}
        </ul>
        <div className="cfa-summary">
          <p className="cfa-total"><span>Subtotal</span><span>{money(subtotal, currency)}</span></p>
          <p className="cfa-small">Shipping and tax at checkout.{renews ? " Subscriptions and their shipping renew until you cancel." : ""}</p>
          <form action={checkout}><SubmitButton busy="Opening checkout…" disabled={blocked}>{holding ? "Back to checkout" : "Checkout"}</SubmitButton></form>
          {blocked ? <p className="cfa-small">Fix the items marked in your cart first.</p> : null}
        </div>
      </div>
    </>
  );
}

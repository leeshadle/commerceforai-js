import Link from "next/link";
import { Suspense } from "react";
import { commerce, money, per } from "../../../lib/commerce";
import { checkout, setQuantity } from "../actions";
import { lineKey, readCart } from "../cart-cookie";

export const metadata = { title: "Cart" };

export default function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Suspense fallback={<p className="cfa-muted">Loading…</p>}><Cart searchParams={searchParams} /></Suspense>;
}

async function Cart({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, cart] = await Promise.all([searchParams, readCart()]);
  if (!cart.length) return <div className="cfa-empty"><p>Your cart is empty.</p><Link href="/shop" className="cfa-button">Keep shopping</Link></div>;

  // Look up current names and prices (the cart cookie holds only variant ids, quantities and the customer's text).
  const { data } = await commerce.products.list({ limit: 100 });
  const variants = new Map((data?.data ?? []).flatMap((p) => p.variants.map((v) => [v.id, { ...v, product: p.name }] as const)));
  const lines = cart.map((l) => ({ ...l, v: variants.get(l.variant_id) })).filter((l) => l.v);
  const currency = lines[0]?.v?.currency ?? "usd";
  const subtotal = lines.reduce((sum, l) => sum + l.v!.price * l.quantity, 0);

  return (
    <div>
      <h1 className="cfa-h1">Cart</h1>
      {error ? <p className="cfa-alert">{error}</p> : null}
      <table className="cfa-table">
        <tbody>
          {lines.map((l) => (
            <tr key={lineKey(l)}>
              <td>{l.v!.product}{l.v!.name !== "Default" ? <span className="cfa-price"> · {l.v!.name}</span> : null}
                {Object.entries(l.properties ?? {}).map(([k, v]) => <div key={k} className="cfa-price">{k}: {v}</div>)}</td>
              <td>
                <form action={setQuantity} style={{ display: "flex", gap: 8 }}>
                  <input type="hidden" name="line" value={lineKey(l)} />
                  <input type="number" name="quantity" min={0} max={99} defaultValue={l.quantity} className="cfa-qty" aria-label="Quantity" />
                  <button className="cfa-button cfa-secondary" style={{ height: 36 }}>Update</button>
                </form>
              </td>
              <td style={{ textAlign: "right" }}>{money(l.v!.price * l.quantity, currency)}{per(l.v!.recurring)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cfa-row">
        <p>Subtotal <strong>{money(subtotal, currency)}</strong> <span className="cfa-price">· shipping and tax at checkout{lines.some((l) => l.v!.recurring) ? ". Subscriptions and their shipping renew until you cancel" : ""}</span></p>
        <form action={checkout}><button className="cfa-button">Checkout</button></form>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { customFields, findProduct, inStock, money, per, stockNote } from "../../../lib/commerce";
import { addToCart } from "../actions";
import { ProductImage } from "../product-image";
import { SubmitButton } from "../submit-button";

// [id] is the product's handle (metadata.handle) or its ID.
type Props = { params: Promise<{ id: string }> };
const load = cache(async (params: Props["params"]) => {
  await connection(); // Stock is read on each visit.
  return findProduct(decodeURIComponent((await params).id));
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product: p } = await load(params);
  return p ? { title: p.name, description: p.description?.slice(0, 160) } : { title: "Product not found" };
}

export default function ProductPage({ params }: Props) {
  return <Suspense fallback={<p className="cfa-wait" role="status">Loading…</p>}><Product params={params} /></Suspense>;
}

async function Product({ params }: Props) {
  const { product: p, error } = await load(params);
  if (error) {
    console.error("CommerceForAI: couldn't load a product:", error.message);
    return <p className="cfa-alert" role="alert">We can&apos;t show this product right now. Please try again in a minute.</p>;
  }
  if (!p) notFound();
  const variants = p.variants.filter((v) => v.active);
  const buyable = variants.filter(inStock);
  const cheapest = variants.reduce((a, b) => (b.price < a.price ? b : a));
  const samePrice = variants.every((v) => v.price === cheapest.price && per(v.recurring) === per(cheapest.recurring));
  const only = variants.length === 1 ? variants[0] : undefined;
  return (
    <div className="cfa-detail">
      <div className="cfa-images">
        {p.images.length ? p.images.slice(0, 7).map((src, i) => <ProductImage key={src} src={src} name={p.name} alt={i ? `${p.name}, picture ${i + 1}` : p.name} />) : <ProductImage name={p.name} />}
      </div>
      <div className="cfa-info">
        <h1 className="cfa-h1">{p.name}</h1>
        <p className="cfa-price">{samePrice ? "" : "From "}{money(cheapest.price, cheapest.currency)}{per(cheapest.recurring)}</p>
        {p.description ? <p className="cfa-text">{p.description}</p> : null}
        {!buyable.length ? <p className="cfa-stock">Sold out</p> : (
          <form action={addToCart} className="cfa-form">
            {only ? (
              <>
                <input type="hidden" name="variant_id" value={only.id} />
                {stockNote(only) ? <p className="cfa-stock">{stockNote(only)}</p> : null}
              </>
            ) : (
              <label className="cfa-field">
                {Object.keys(variants[0]?.options ?? {}).join(" / ") || "Option"}
                <select name="variant_id" defaultValue={buyable[0]?.id}>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id} disabled={!inStock(v)}>{[v.name, samePrice ? "" : money(v.price, v.currency) + per(v.recurring), stockNote(v)].filter(Boolean).join(" · ")}</option>
                  ))}
                </select>
              </label>
            )}
            {customFields(p).map((f) => (
              <label key={f} className="cfa-field">{f}<input name={`property:${f}`} maxLength={120} required /></label>
            ))}
            <label className="cfa-field">
              Quantity
              <input type="number" name="quantity" min={1} max={Math.min(99, only?.inventory.available ?? 99)} defaultValue={1} className="cfa-number" />
            </label>
            <SubmitButton busy="Adding…">Add to cart</SubmitButton>
          </form>
        )}
        {variants.some((v) => v.recurring) ? <p className="cfa-small">Subscriptions renew automatically, shipping included in each charge, until you cancel.</p> : null}
      </div>
    </div>
  );
}

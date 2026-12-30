import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { inStock, listProducts, money, per, productPath } from "../../lib/commerce";
import { ProductImage } from "./product-image";

export const metadata = { title: "Shop" };

export default function ShopPage() {
  return (
    <>
      <h1 className="cfa-h1">Shop</h1>
      <Suspense fallback={<p className="cfa-wait" role="status">Loading…</p>}><Products /></Suspense>
    </>
  );
}

async function Products() {
  await connection(); // Prices and stock are read on each visit, never frozen at build time.
  const { products, error } = await listProducts();
  if (error) {
    console.error("CommerceForAI: couldn't list products:", error.message);
    return <p className="cfa-alert" role="alert">We can&apos;t show the products right now. Please try again in a minute.</p>;
  }
  if (!products.length) return <p className="cfa-text cfa-muted">No products yet.</p>; // Add some with the SDK, the MCP server or the dashboard.
  return (
    <div className="cfa-grid">
      {products.map((p) => {
        const active = p.variants.filter((v) => v.active);
        const cheapest = active.reduce((a, b) => (b.price < a.price ? b : a));
        return (
          <Link key={p.id} href={productPath(p)} className="cfa-card">
            <ProductImage src={p.images[0]} name={p.name} alt="" />
            <p className="cfa-title">{p.name}</p>
            <p className="cfa-price">
              {active.some((v) => v.price !== cheapest.price) ? "From " : ""}{money(cheapest.price, cheapest.currency)}{per(cheapest.recurring)}
              {active.some(inStock) ? "" : " · Sold out"}
            </p>
          </Link>
        );
      })}
    </div>
  );
}

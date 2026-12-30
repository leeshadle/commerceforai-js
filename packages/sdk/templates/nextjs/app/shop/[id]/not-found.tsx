import Link from "next/link";

export default function ProductNotFound() {
  return (
    <div className="cfa-empty">
      <h1 className="cfa-h1">We couldn&apos;t find that product</h1>
      <p>The link may be old, or it may not be sold any more.</p>
      <Link href="/shop" className="cfa-button">See all products</Link>
    </div>
  );
}

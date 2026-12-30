import Link from "next/link";
import { CartLink, ShopLink } from "./links";
import "./shop.css";

// Sits inside your site's own layout, header and footer. Colours, corners and widths: the list at the top of shop.css.
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="cfa-shop">
      {/* Hides itself once <CartLink /> from ./links is in your own header. */}
      <nav className="cfa-bar" aria-label="Shop"><ShopLink>All products</ShopLink><CartLink /></nav>
      {children}
      <p className="cfa-foot"><Link href="/shop/orders">Find an order</Link></p>
    </div>
  );
}

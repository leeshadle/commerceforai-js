"use client";

// Links for your own header, in server or client components:
//   import { CartLink, ShopLink } from "@/app/shop/links";
//   <ShopLink /> <CartLink />
// They take className and any other link props. Once <CartLink /> is in your header, the shop's own small bar hides itself.
import Link from "next/link";
import { useEffect, useSyncExternalStore, type ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof Link>, "href">;

export function ShopLink({ children = "Shop", ...props }: Props) {
  return <Link {...props} href="/shop">{children}</Link>;
}

/** "Cart (2)". The number comes from a cookie the shop sets, so your pages stay static. */
export function CartLink({ children = "Cart", className = "", ...props }: Props) {
  const count = useSyncExternalStore(subscribe, readCount, () => 0);
  return <Link {...props} href="/shop/cart" className={`cfa-cart-link ${className}`}>{children}{count ? ` (${count})` : ""}</Link>;
}

const CHANGED = ["cfa:cart", "focus", "pageshow"];
const readCount = () => Number(document.cookie.match(/(?:^|; )shop_count=(\d+)/)?.[1] ?? 0);
function subscribe(update: () => void) {
  for (const e of CHANGED) window.addEventListener(e, update);
  return () => { for (const e of CHANGED) window.removeEventListener(e, update); };
}

/** The cart page renders this so the number in your header follows the cart. */
export function CartChanged({ count }: { count: number }) {
  useEffect(() => { window.dispatchEvent(new Event("cfa:cart")); }, [count]);
  return null;
}

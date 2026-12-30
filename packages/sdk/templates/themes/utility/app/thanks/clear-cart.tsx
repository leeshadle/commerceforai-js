"use client";

import { useEffect } from "react";
import { clearCart } from "@/lib/actions";

/** Empty the cart once the order is confirmed (cookies can't be changed while rendering). */
export function ClearCart() {
  useEffect(() => { void clearCart(); }, []);
  return null;
}

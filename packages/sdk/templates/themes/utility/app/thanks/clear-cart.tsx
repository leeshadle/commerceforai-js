"use client";

import { useEffect } from "react";
import { finishCheckout } from "@/lib/actions";

/** Empty the cart once the order is confirmed (cookies can't be changed while rendering). */
export function ClearCart() {
  useEffect(() => { void finishCheckout(); }, []);
  return null;
}

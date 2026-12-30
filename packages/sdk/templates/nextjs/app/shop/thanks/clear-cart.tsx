"use client";

import { useEffect } from "react";
import { finishCheckout } from "../actions";

/** Empty the cart once the order is confirmed (cookies can't be changed while rendering). */
export function ClearCart() {
  useEffect(() => { void finishCheckout().then(() => window.dispatchEvent(new Event("cfa:cart"))); }, []);
  return null;
}

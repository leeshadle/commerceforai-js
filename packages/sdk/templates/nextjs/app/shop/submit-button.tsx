"use client";

import { useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** A form's button. It waits while the form is sent, so a double click can't start two checkouts. */
export function SubmitButton({ children, busy, disabled }: { children: ReactNode; busy: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  // Back from Stripe with the browser's back button: the page is a snapshot from before, so load it fresh.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  return <button className="cfa-button" disabled={disabled || pending}>{pending ? busy : children}</button>;
}

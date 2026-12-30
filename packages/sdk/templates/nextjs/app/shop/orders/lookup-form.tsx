"use client";

import { useActionState } from "react";
import { lookupOrder, type LookupState } from "../actions";

export function LookupForm() {
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupOrder, null);
  const order = state?.order;
  return (
    <>
      <form action={action} className="cfa-form cfa-lookup">
        <label className="cfa-field">Order number<input name="number" inputMode="numeric" placeholder="1001" required /></label>
        <label className="cfa-field">Email<input name="email" type="email" autoComplete="email" required /></label>
        <button className="cfa-button" disabled={pending}>{pending ? "Looking…" : "Find order"}</button>
      </form>
      {state?.error ? <p className="cfa-alert" role="alert">{state.error}</p> : null}
      {order ? (
        <div role="status" className="cfa-found">
          <h2 className="cfa-h2">Order #{order.number}: {order.status}</h2>
          <ul className="cfa-rows">
            {order.items.map((i, n) => <li key={n}>{i}</li>)}
            <li><strong>Total</strong><strong>{order.total}</strong></li>
            {order.tracking.map((t) => <li key={t.number}><span>Shipped{t.carrier ? ` with ${t.carrier}` : ""}</span>{t.url ? <a href={t.url} className="cfa-link">{t.number}</a> : <span>{t.number}</span>}</li>)}
          </ul>
          {order.page ? <p><a href={order.page} className="cfa-link">Track this order</a></p> : null}
        </div>
      ) : null}
    </>
  );
}

"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Variant } from "commerceforai";
import { addToCart } from "@/lib/actions";

const money = (v: Variant) => new Intl.NumberFormat("en-US", { style: "currency", currency: v.currency.toUpperCase() }).format(v.price / 100);
const schedule = (r: Variant["recurring"]) => (!r ? "" : r.interval_count === 1 ? ` a ${r.interval}` : ` every ${r.interval_count} ${r.interval}s`);

const SWATCH: Record<string, string> = {
  bone: "#e9e4d8", pine: "#2f4a3a", rust: "#a4532f", charcoal: "#38383a", sand: "#d8c3a0", white: "#f6f5f1",
  olive: "#5b6142", navy: "#26324a", natural: "#e6dcc6", lake: "#5f7f95", heather: "#a8a7a2", ink: "#1f2329",
  black: "#111111",
};

// The price of the chosen variant, then colour as dots, other options (size) as tracked mono buttons; resolves to one variant id.
export function VariantPicker({ variants, fields, children }: { variants: Variant[]; /** Text the customer must type */ fields: string[]; children?: ReactNode }) {
  const optionNames = Object.keys(variants[0]?.options ?? {});
  const values = (name: string) => [...new Set(variants.map((v) => v.options[name]))];
  const firstBuyable = variants.find((v) => available(v)) ?? variants[0];
  const [picked, setPicked] = useState<Record<string, string>>(firstBuyable?.options ?? {});
  const variant = useMemo(
    () => variants.find((v) => optionNames.every((n) => v.options[n] === picked[n])),
    [variants, optionNames, picked],
  );
  const buyable = !!variant && available(variant);

  const shown = variant ?? firstBuyable;
  return (
    <>
    {shown ? <p className="mt-3 text-[17px] tracking-[0.08em] text-ink" aria-live="polite">{money(shown)} {shown.currency.toUpperCase()}{schedule(shown.recurring)}</p> : null}
    {children}
    <form action={addToCart} className="mt-6 space-y-5">
      {optionNames.map((name) => (
        <fieldset key={name}>
          <legend className="label mb-2 text-[13px] normal-case tracking-[0.06em]">
            {name}: {picked[name]}
          </legend>
          <div className="flex flex-wrap gap-2">
            {values(name).map((value) => {
              const active = picked[name] === value;
              const soldOut = !variants.some((v) => v.options[name] === value && available(v) && optionNames.every((n) => n === name || v.options[n] === picked[n]));
              return name.toLowerCase() === "color" && SWATCH[value.toLowerCase()] ? (
                <button
                  key={value}
                  type="button"
                  aria-label={value}
                  aria-pressed={active}
                  onClick={() => setPicked({ ...picked, [name]: value })}
                  className={`h-5 w-5 rounded-full ring-offset-2 ${active ? "ring-1 ring-ink" : ""}`}
                  style={{ background: SWATCH[value.toLowerCase()], boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)" }}
                />
              ) : (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPicked({ ...picked, [name]: value })}
                  className={`label h-9 min-w-11 border px-3 text-[12px] ${active ? "border-ink text-ink" : "border-line"} ${soldOut ? "line-through opacity-40" : ""}`}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      {fields.map((f) => (
        <label key={f} className="label block text-[13px] normal-case tracking-[0.06em]">
          {f}
          <input name={`property:${f}`} maxLength={120} required className="mt-2 block h-11 w-full border border-line bg-transparent px-3 text-ink outline-none focus:border-ink" />
        </label>
      ))}
      {variant && variant.inventory.available !== null && variant.inventory.available > 0 && variant.inventory.available <= 5
        ? <p className="label text-[12px] text-ink">Only {variant.inventory.available} left</p> : null}
      <input type="hidden" name="variant_id" value={variant?.id ?? ""} />
      <input type="hidden" name="quantity" value="1" />
      <button className="btn btn-outline w-full" disabled={!buyable}>
        {buyable ? "Add to cart" : "Sold out"}
      </button>
      {shown?.recurring ? <p className="text-[12px]">Renews automatically, with shipping, until you cancel.</p> : null}
    </form>
    </>
  );
}

function available(v: Variant) {
  return v.active && (v.inventory.available === null || v.inventory.available > 0);
}

# commerceforai

Products, inventory, checkout, orders, shipping, returns and print-on-demand on top of your own Stripe account. One API key, built for you and your AI coding agent.

```bash
npm install commerceforai
```

```ts
import { Commerce } from "commerceforai";

const commerce = new Commerce(process.env.COMMERCEFORAI_API_KEY);

const { data: product, error } = await commerce.products.create({ name: "Trail Tee", price: 3600, inventory: 25 });
const { data: checkout } = await commerce.checkouts.create({
  items: [{ variant_id: product!.variants[0]!.id, quantity: 1 }],
  success_url: "https://yoursite.com/thanks",
});
// Send the customer to checkout.url
```

Every method returns `{ data, error }`. All money is an integer in cents.

## From nothing to a tested store (for coding agents)

```bash
npx commerceforai init                     # free test store, no sign-up; saves COMMERCEFORAI_API_KEY to .env.local
npx commerceforai init --template nextjs   # Next.js App Router: also adds /shop (grid, product pages, cart, checkout)
npx commerceforai init --template astro    # the same for Astro
```

The shop sits inside your site's own layout and uses its font, text colour and background. To finish it:

- Put `<ShopLink />` and `<CartLink />` in your header (Next.js: `app/shop/links`, Astro: `src/components`). The shop's own small bar then hides itself.
- Match your brand with CSS variables in your own stylesheet, all optional: `--cfa-accent` (buttons), `--cfa-button-text`, `--cfa-muted`, `--cfa-border`, `--cfa-radius`, `--cfa-width`, `--cfa-gutter`.
- Give each product a handle, `metadata: { handle: "trail-tee" }`. Its page is then `/shop/trail-tee`, which stays the same when you go live. Product IDs change.

`init` keeps the API key out of git and names the store from your project (`--name` sets it; `commerce.store.update({ name })` changes it later).
With `--json` the key isn't printed, because it's in the file; add `--print` to include it.

Products with sizes or colors are variants:

```ts
await commerce.products.create({
  name: "Trail Tee",
  variants: ["S", "M", "L"].map((size) => ({ name: size, options: { Size: size }, sku: `TEE-${size}`, price: 2500, inventory: 20 })),
});
// Many at once: commerce.products.createMany([...]) (up to 100)
```

Prove a purchase works without a browser:

```bash
npx commerceforai test-order    # buys in-stock variants on the test store and prints the paid order
```

Stripe's hosted checkout page doesn't run in headless browsers, so don't try to script it. `test-order`
(in code: `commerce.store.simulateOrder({ items })`, MCP: `simulate_order`) runs the same purchase path:
stock is committed, the order is created and paid, events and your webhooks fire. It never charges a card or
emails anyone. To pay by hand in your own browser, use card 4242 4242 4242 4242.

### After the first test order: hand it to the owner

A new store is a test store that belongs to nobody yet: it can't take real money, and it isn't in anyone's dashboard.
`test-order` ends with a short "Tell the user:" note saying so (`tell_user` with `--json`). One command covers both:

```bash
npx commerceforai go-live    # one page: sign in, own the store, connect Stripe (about 5 minutes; bank details and ID ready)
npx commerceforai claim      # or just own the test store for now
npx commerceforai status     # what's left before real orders (in code: commerce.store.setupStatus())
```

Don't send the user a dashboard link for a store nobody has claimed; it won't open for them.

Free for your store's first 10 sales. After that it's a flat $20 a month per store, with no percentage of your sales. Stripe's own processing fees are separate. Test mode is always free.

Your data stays yours: payments run on your own Stripe account, and `npx commerceforai export` saves products,
orders, customers and everything else as JSON.

## What's included

- `commerceforai`: products, variants, inventory, checkouts, orders, returns, shipping labels, collections, discounts, customers, reports, webhooks, image hosting, Printify tools, test/live sync
- `commerceforai/react`: `CartProvider`, `useCart`, `useVariantPicker`, `useClearCartOnSuccess` (draw nothing, fit any design)
- `commerceforai/cart`: the same cart logic with no framework
- `createCheckoutHandler()`: a one-line server route for your cart

## Links

- [Docs](https://commerceforai.com/docs)
- [Quickstart](https://commerceforai.com/docs/quickstart)
- [For AI agents: llms.txt](https://commerceforai.com/llms.txt)
- [MCP server](https://www.npmjs.com/package/@commerceforai/mcp)

MIT licensed.

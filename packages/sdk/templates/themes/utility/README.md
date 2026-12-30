# utility: a CommerceForAI storefront theme

Technical-catalogue minimalism: tracked monospace for labels and prices, a neutral grotesk for names and headings,
products on flat grey tiles, square corners. The look is based on our measurements of a reference store
(https://commerceforai.com/inspiration#notom); this is a clean reimplementation with no code, assets or copy from it.

Live demo: https://commerceforai-theme-utility.vercel.app · Theme page: https://commerceforai.com/themes/utility

Stack: Next.js 16 (App Router) + Tailwind v4 + the `commerceforai` SDK. Checkout is Stripe Checkout via CommerceForAI.

```bash
npx commerceforai@latest init --theme utility --dir my-store   # the theme + a free test store + API key in .env.local
cd my-store && npm install
npm run dev
```

Without a key (e.g. after copying this folder by hand) it runs on demo products; `npx commerceforai init` inside it adds a test store.

## Where things are

| file | what |
| --- | --- |
| `app/tokens.css` | **the theme**: colours, fonts, radii, spacing as `--t-*` variables |
| `app/globals.css` | maps tokens into Tailwind `@theme` (`bg-surface`, `font-mono`, `px-gutter`...) + `.label`, `.btn` |
| `lib/site.ts` | store name, announcement, hero, intro, home tiles, product notes, footer links (all placeholders: replace them) |
| `lib/commerce.ts` | SDK client; falls back to `lib/demo.ts` with no API key |
| `lib/cart-lines.ts` | cart rules: stock checks, and what the shopper is told when a checkout can't start |
| `lib/actions.ts` | add to cart, change quantity, checkout (server actions) |
| `app/page.tsx` | home: full-bleed hero, intro, 2-up featured, split category tiles |
| `app/collection/page.tsx` | 4-column edge-to-edge grid (2 on mobile) |
| `app/products/[id]/` | 3-tile gallery strip, narrow info column, colour dots + size buttons |
| `app/cart/page.tsx` | table cart, quantity stepper, estimated total, solid checkout |

The cart is a cookie (variant ids + quantities), so there's no database.

Give each product a handle (`metadata: { handle: "trail-tee" }`): its page is then `/products/trail-tee`, which stays the
same when you go live. Without one the address uses the product ID, which changes.

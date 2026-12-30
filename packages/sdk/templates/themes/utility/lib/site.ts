// Store copy lives here. Everything below is placeholder text: replace it with your own before you share the site.
// Only say what's true of your store (materials, shipping times, returns): customers can hold you to it.
export const site = {
  name: "Trailhead",
  announcement: "Welcome to our store",
  hero: {
    title: "Your headline goes here.",
    subline: "One line about what you sell.",
    cta: "Shop the collection",
  },
  intro: "Two or three sentences about who makes these products and why. Edit this in lib/site.ts.",
  /** Wide colour tiles on the home page, e.g. [{ title: "Candles", href: "/collection", tone: "#d8d4c8" }]. Empty: none. */
  tiles: [] as { title: string; href: string; tone: string }[],
  /** Short facts under every product, e.g. ["Ships in 2 days from Oregon"]. Empty: nothing is shown. */
  productNotes: [] as string[],
  /** Extra footer links, e.g. [{ title: "Shipping & returns", href: "/shipping" }]. Add the pages first. */
  footerLinks: [] as { title: string; href: string }[],
};

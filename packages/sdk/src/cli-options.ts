/** Small CLI decisions kept out of cli.ts (which runs on import) so they can be tested. */

export type CliOptions = Record<string, string | boolean | undefined>;

/**
 * Should `go-live` wait for the owner? Only when someone is watching: an interactive terminal without
 * --json, or an explicit --wait. Agent shell tools time out after a few minutes and --json prints nothing
 * until the end, so agents and scripts get the result at once and poll `npx commerceforai status`
 * (or go_live_status) instead.
 */
export function shouldWait(o: CliOptions, isTTY: boolean): boolean {
  if (o["no-wait"]) return false;
  if (o.wait) return true;
  return isTTY && !o.json;
}

/**
 * The file holding COMMERCEFORAI_API_KEY, if one was named. `--save-to` is the documented flag: Node 20+ can take
 * `--env-file` for itself and exit when the file doesn't exist yet. `--env-file` still works where Node lets it through.
 */
export function keyFile(o: CliOptions): string | undefined {
  for (const v of [o["save-to"], o["env-file"]]) if (typeof v === "string" && v) return v;
  return undefined;
}

/** Adds `--save-to <file>` to the commands in a text when the key isn't in a file they look in by default. */
export function withKeyFile(text: string, file: string | undefined): string {
  if (!file || /^(\.\/)?\.env(\.local)?$/.test(file)) return text;
  const arg = /^[\w./@:\\-]+$/.test(file) ? file : JSON.stringify(file);
  return text.replace(/npx commerceforai (go-live|claim|test-order|status)\b/g, (m) => `${m} --save-to ${arg}`);
}

/** The parts of GET /v1/store/go_live used here. `claimed` is missing on older APIs: then we don't know. */
export type OwnerState = { status?: string; taking_payments?: boolean; claimed?: boolean };

/** What a test store is right after init. */
export const NEW_STORE: OwnerState = { status: "not_live", taking_payments: false, claimed: false };

/**
 * What the user should know about a store that isn't theirs yet or can't take real money yet, one fact per
 * line. null once neither applies, or when we couldn't find out.
 */
export function tellUser(s: OwnerState | null): string | null {
  if (!s || s.taking_payments || s.status === "live") return null;
  if (s.status === "setup_needed")
    return "The live store exists but can't take payments until Stripe is connected. `npx commerceforai status` shows what's left.";
  if (s.status !== "not_live") return null;
  const unclaimed = s.claimed === false;
  return [
    "This is a test store. It can't take real money yet.",
    ...(unclaimed ? ["It isn't in your account yet, so you can't see it in the dashboard."] : []),
    `To take real orders, run \`npx commerceforai go-live\`. It opens one page where you sign in, ${unclaimed ? "own the store" : "create the live store"} and connect Stripe (about 5 minutes; have your bank details and ID ready).`,
    ...(unclaimed ? ["To just own it for now, run `npx commerceforai claim`."] : []),
  ].join("\n");
}

/** The text as a "Tell the user:" block for the terminal. */
export const tellUserBlock = (text: string) =>
  `Tell the user:\n${text.split("\n").filter((l) => l.trim()).map((l) => `  ${l.trim()}`).join("\n")}`;

/** The same text on one line, for --json. */
export const oneLine = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean).join(" ");

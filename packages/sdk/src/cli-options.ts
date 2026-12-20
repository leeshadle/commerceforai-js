/** Small CLI decisions kept out of cli.ts (which runs on import) so they can be tested. */

/**
 * Should `go-live` wait for the owner? Only when someone is watching: an interactive terminal without
 * --json, or an explicit --wait. Agent shell tools time out after a few minutes and --json prints nothing
 * until the end, so agents and scripts get the result at once and poll `npx commerceforai status`
 * (or go_live_status) instead.
 */
export function shouldWait(o: Record<string, string | boolean | undefined>, isTTY: boolean): boolean {
  if (o["no-wait"]) return false;
  if (o.wait) return true;
  return isTTY && !o.json;
}

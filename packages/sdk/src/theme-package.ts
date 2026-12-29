/** A new theme store's package.json and package-lock.json. Kept out of cli.ts (which runs on import) so it can be tested. */

const appName = (folder: string) => folder.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "store";

/**
 * Names the app after its folder and asks for this CLI's own version of commerceforai or newer, so `npx commerceforai`
 * inside the store never runs an older CLI than the one that made it.
 */
export function themePackage(json: string, folder: string, version: string): string {
  const pkg = JSON.parse(json);
  pkg.name = appName(folder);
  pkg.dependencies = { ...pkg.dependencies, commerceforai: `^${version}` };
  return JSON.stringify(pkg, null, 2) + "\n";
}

/**
 * The matching lockfile. Everything else stays pinned; commerceforai has no entry, so `npm install` picks the newest
 * version in range and writes it in. (An entry can't ship with the theme: its checksum isn't known until we publish.)
 */
export function themeLock(json: string, folder: string, version: string): string {
  const lock = JSON.parse(json);
  lock.name = appName(folder);
  const root = lock.packages[""];
  root.name = lock.name;
  root.dependencies = { ...root.dependencies, commerceforai: `^${version}` };
  delete lock.packages["node_modules/commerceforai"];
  return JSON.stringify(lock, null, 2) + "\n";
}

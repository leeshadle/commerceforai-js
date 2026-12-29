import { describe, expect, it } from "vitest";
import { keyFile, NEW_STORE, oneLine, shouldWait, tellUser, tellUserBlock, withKeyFile } from "../src/cli-options.js";

describe("go-live waits for the owner only when someone is watching", () => {
  it("interactive terminal: waits", () => expect(shouldWait({}, true)).toBe(true));
  it("no terminal (agent shells, CI): returns at once", () => expect(shouldWait({}, false)).toBe(false));
  it("--json never waits by default, even in a terminal", () => {
    expect(shouldWait({ json: true }, true)).toBe(false);
    expect(shouldWait({ json: true }, false)).toBe(false);
  });
  it("--wait waits explicitly, with or without --json or a terminal", () => {
    expect(shouldWait({ wait: true }, false)).toBe(true);
    expect(shouldWait({ json: true, wait: true }, false)).toBe(true);
  });
  it("--no-wait wins over everything", () => expect(shouldWait({ "no-wait": true, wait: true }, true)).toBe(false));
});

describe("--save-to and --env-file", () => {
  it("--save-to wins, --env-file still works, neither means the default", () => {
    expect(keyFile({ "save-to": "a.env", "env-file": "b.env" })).toBe("a.env");
    expect(keyFile({ "env-file": "b.env" })).toBe("b.env");
    expect(keyFile({})).toBeUndefined();
  });
  it("printed commands say where the key is, unless it's in a file they read anyway", () => {
    expect(withKeyFile("run `npx commerceforai go-live`", "config/shop.env")).toBe("run `npx commerceforai go-live --save-to config/shop.env`");
    expect(withKeyFile("npx commerceforai claim", "my keys.env")).toBe('npx commerceforai claim --save-to "my keys.env"');
    for (const f of [undefined, ".env", ".env.local", "./.env.local"]) expect(withKeyFile("npx commerceforai claim", f)).toBe("npx commerceforai claim");
  });
});

describe("what to tell the user", () => {
  it("unclaimed test store: test only, not theirs yet, go-live, claim", () => {
    const t = tellUser(NEW_STORE)!;
    expect(t).toMatch(/can't take real money yet/);
    expect(t).toMatch(/isn't in your account yet/);
    expect(t).toMatch(/npx commerceforai go-live/);
    expect(t).toMatch(/npx commerceforai claim/);
    expect(t).not.toMatch(/expire|delete|dashboard\/|https?:/i);
  });
  it("claimed, or an older API that doesn't say: nothing about ownership", () => {
    for (const claimed of [true, undefined]) {
      const t = tellUser({ status: "not_live", taking_payments: false, claimed })!;
      expect(t).toMatch(/npx commerceforai go-live/);
      expect(t).not.toMatch(/isn't in your account|npx commerceforai claim/);
    }
  });
  it("live store without Stripe: only what's left", () =>
    expect(tellUser({ status: "setup_needed", taking_payments: false, claimed: true })).toMatch(/until Stripe is connected/));
  it("nothing once it no longer applies, or when we couldn't find out", () => {
    expect(tellUser({ status: "live", taking_payments: true, claimed: true })).toBeNull();
    expect(tellUser({ status: "setup_needed", taking_payments: true, claimed: true })).toBeNull();
    expect(tellUser(null)).toBeNull();
    expect(tellUser({})).toBeNull();
  });
  it("one block for the terminal, one line for --json", () => {
    expect(tellUserBlock("A.\nB.")).toBe("Tell the user:\n  A.\n  B.");
    expect(oneLine(tellUser(NEW_STORE)!)).not.toContain("\n");
  });
});
